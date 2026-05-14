/**
 * SpedC100Parser — lê arquivo SPED Fiscal em streaming, emitindo
 * registros C100 em lotes.
 *
 * Performance:
 *   • readline com crlfDelay:Infinity processa LF/CRLF/CR.
 *   • Sem JSON.parse, sem regex pesada: split('|') é ~5x mais rápido
 *     que regex sobre strings curtas.
 *   • Memória O(chunkSize) — buffer é drenado a cada onBatch.
 *
 * Resilência:
 *   • Linhas malformadas são reportadas via onLineError e puladas.
 *   • Falha de onBatch propaga (sink saturado é fatal — não temos
 *     política de retry no parser; isso é responsabilidade do caller).
 */
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';

import { ChaveAcesso } from '../../../../shared/fiscal/chave-acesso.js';
import { parseValorBrToCentavos } from '../../../../shared/fiscal/valor-monetario.js';
import { ValidationError } from '../../../../shared/kernel/error.js';
import type {
  FiscalSourceParser,
  ParseOptions,
  ParseStats,
} from '../../application/ports/fiscal-source-parser.port.js';
import type { CodigoSituacaoSped, SpedC100Record } from '../../domain/sped-c100.js';

const C100_PREFIX = '|C100|';
const COD_SIT_VALIDOS: ReadonlySet<string> = new Set([
  '00',
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
]);

function parseLineC100(line: string, lineNumber: number): SpedC100Record | ValidationError {
  // Layout: |C100|IND_OPER|IND_EMIT|COD_PART|COD_MOD|COD_SIT|SER|NUM_DOC|CHV_NFE|DT_DOC|DT_E_S|VL_DOC|...
  //  índice:   1     2       3        4        5       6      7      8       9       10      11      12
  const fields = line.split('|');
  if (fields.length < 13) {
    return new ValidationError(`Linha C100 com menos de 13 campos`, {
      details: { lineNumber, fieldsCount: fields.length },
    });
  }

  const indOper = (fields[2] ?? '').trim();
  const indEmit = (fields[3] ?? '').trim();
  const codSit = (fields[6] ?? '').trim();
  const serie = (fields[7] ?? '').trim();
  const numero = (fields[8] ?? '').trim();
  const chaveRaw = fields[9] ?? '';
  const dtDoc = (fields[10] ?? '').trim();
  const dtES = (fields[11] ?? '').trim();
  const vlDocRaw = (fields[12] ?? '').trim();

  if (indOper !== '0' && indOper !== '1') {
    return new ValidationError(`IND_OPER inválido: "${indOper}"`, {
      details: { lineNumber, indOper },
    });
  }
  if (indEmit !== '0' && indEmit !== '1') {
    return new ValidationError(`IND_EMIT inválido: "${indEmit}"`, {
      details: { lineNumber, indEmit },
    });
  }
  if (!COD_SIT_VALIDOS.has(codSit)) {
    return new ValidationError(`COD_SIT inválido: "${codSit}"`, {
      details: { lineNumber, codSit },
    });
  }

  const chaveResult = ChaveAcesso.parseRaw(chaveRaw);
  if (chaveResult.kind === 'err') return chaveResult.error;

  const valorResult = parseValorBrToCentavos(vlDocRaw);
  if (valorResult.kind === 'err') return valorResult.error;

  return {
    lineNumber,
    chave: chaveResult.value,
    indOper,
    indEmit,
    codSit: codSit as CodigoSituacaoSped,
    serie,
    numero,
    dtDoc,
    dtES,
    valorCentavos: valorResult.value,
  };
}

export class SpedC100Parser implements FiscalSourceParser<SpedC100Record> {
  public async parse(input: Readable, options: ParseOptions<SpedC100Record>): Promise<ParseStats> {
    const t0 = performance.now();
    const chunkSize = options.chunkSize ?? 5_000;
    const rl = createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY });
    const buffer: SpedC100Record[] = [];

    let lineNumber = 0;
    let recordsEmitted = 0;
    let errorsSkipped = 0;

    for await (const line of rl) {
      lineNumber++;
      // Fast-path: descarta linhas que não nos interessam antes do split.
      if (!line.startsWith(C100_PREFIX)) continue;

      const parsed = parseLineC100(line, lineNumber);
      if (parsed instanceof ValidationError) {
        errorsSkipped++;
        options.onLineError?.(lineNumber, parsed);
        continue;
      }

      buffer.push(parsed);
      recordsEmitted++;
      if (buffer.length >= chunkSize) {
        await options.onBatch(buffer);
        buffer.length = 0;
      }
    }

    if (buffer.length > 0) {
      await options.onBatch(buffer);
      buffer.length = 0;
    }

    return {
      linesRead: lineNumber,
      recordsEmitted,
      errorsSkipped,
      durationMs: Math.round(performance.now() - t0),
    };
  }
}
