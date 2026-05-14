/**
 * SefazXlsxParser — lê planilha SEFAZ (.xlsx) em streaming via exceljs.
 *
 * Sequência:
 *   1. Abre o WorkbookReader em modo streaming (não carrega tudo).
 *   2. Lê PRIMEIRA linha como header → detectColumnMap.
 *   3. Falha rápida se não houver coluna `chave`.
 *   4. Cada linha subsequente: extrai por índice mapeado,
 *      normaliza chave, converte valor BRL→centavos, normaliza datas.
 *   5. Buffer chunkSize, await onBatch.
 *
 * O HTML original carregava o XLSX inteiro em memória via SheetJS.
 * Aqui usamos streaming para suportar planilhas de qualquer tamanho.
 *
 * NOTA: o limite prático SEFAZ é ~2000 linhas por export, então em
 * dev a diferença não aparece — mas a infra está pronta para SEFAZ
 * remover esse cap.
 */
import type { Readable } from 'node:stream';

import ExcelJS from 'exceljs';

import { ChaveAcesso } from '../../../../shared/fiscal/chave-acesso.js';
import { parseValorBrToCentavos } from '../../../../shared/fiscal/valor-monetario.js';
import { ValidationError } from '../../../../shared/kernel/error.js';
import type {
  FiscalSourceParser,
  ParseOptions,
  ParseStats,
} from '../../application/ports/fiscal-source-parser.port.js';
import type { SefazNotaRecord } from '../../domain/sefaz-nota.js';

import { type CampoSefaz, type ColumnMap, detectColumnMap } from './_column-detector.js';

type CellValue = ExcelJS.CellValue;

function cellToString(v: CellValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object' && 'text' in v && typeof v.text === 'string') return v.text;
  if (typeof v === 'object' && 'result' in v) return cellToString(v.result);
  // Fallback explícito: serializa via JSON (não chama String() em object).
  return JSON.stringify(v);
}

function cellToIsoDate(v: CellValue): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) {
    // Date-only ISO (yyyy-mm-dd) para datas fiscais — sem horário.
    return v.toISOString().slice(0, 10);
  }
  if (typeof v === 'string') {
    // Tenta interpretar dd/mm/yyyy (formato BR dominante na planilha SEFAZ).
    const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(v.trim());
    if (m) {
      const [, dd, mm, yyyy] = m;
      if (dd && mm && yyyy) return `${yyyy}-${mm}-${dd}`;
    }
    return v;
  }
  if (typeof v === 'object' && 'text' in v && typeof v.text === 'string') {
    return cellToIsoDate(v.text);
  }
  return null;
}

function getCell(row: ExcelJS.Row, map: ColumnMap, campo: CampoSefaz): CellValue {
  const idx = map[campo];
  if (idx === undefined) return null;
  // exceljs é 1-indexed
  return row.getCell(idx + 1).value;
}

export class SefazXlsxParser implements FiscalSourceParser<SefazNotaRecord> {
  public async parse(input: Readable, options: ParseOptions<SefazNotaRecord>): Promise<ParseStats> {
    const t0 = performance.now();
    const chunkSize = options.chunkSize ?? 5_000;
    const sourceName = options.sourceName ?? '<stream>';

    const workbook = new ExcelJS.stream.xlsx.WorkbookReader(input, {
      entries: 'emit',
      sharedStrings: 'cache',
      worksheets: 'emit',
    });

    const buffer: SefazNotaRecord[] = [];
    let rowNumber = 0;
    let recordsEmitted = 0;
    let errorsSkipped = 0;
    let columnMap: ColumnMap | null = null;

    for await (const worksheet of workbook) {
      for await (const row of worksheet) {
        rowNumber++;

        // 1ª linha = header → identifica colunas.
        if (rowNumber === 1) {
          const header: string[] = [];
          row.eachCell({ includeEmpty: true }, (cell) => {
            header.push(cellToString(cell.value));
          });
          columnMap = detectColumnMap(header);
          if (columnMap.chave === undefined) {
            throw new ValidationError(
              `Coluna de chave de acesso não encontrada em "${sourceName}"`,
              { details: { headers: header } },
            );
          }
          continue;
        }
        if (!columnMap) continue;

        const chaveRaw = cellToString(getCell(row, columnMap, 'chave'));
        const chaveResult = ChaveAcesso.parseRaw(chaveRaw);
        if (chaveResult.kind === 'err') {
          errorsSkipped++;
          options.onLineError?.(rowNumber, chaveResult.error);
          continue;
        }

        const situacao = cellToString(getCell(row, columnMap, 'situacao')).trim();
        const dtEmissao = cellToIsoDate(getCell(row, columnMap, 'dt_emissao'));
        const dtAutorizacao = cellToIsoDate(getCell(row, columnMap, 'dt_autorizacao'));
        const numero = cellToString(getCell(row, columnMap, 'num_nf')).trim();
        const serie = cellToString(getCell(row, columnMap, 'serie')).trim();
        const valorRaw = cellToString(getCell(row, columnMap, 'valor'));

        const valorResult = parseValorBrToCentavos(valorRaw);
        if (valorResult.kind === 'err') {
          errorsSkipped++;
          options.onLineError?.(rowNumber, valorResult.error);
          continue;
        }

        buffer.push({
          rowNumber,
          chave: chaveResult.value,
          chaveRaw,
          situacao,
          dtEmissao,
          dtAutorizacao,
          numero,
          serie,
          valorCentavos: valorResult.value,
          arquivo: sourceName,
        });
        recordsEmitted++;

        if (buffer.length >= chunkSize) {
          await options.onBatch(buffer);
          buffer.length = 0;
        }
      }
    }

    if (buffer.length > 0) {
      await options.onBatch(buffer);
      buffer.length = 0;
    }

    return {
      linesRead: rowNumber,
      recordsEmitted,
      errorsSkipped,
      durationMs: Math.round(performance.now() - t0),
    };
  }
}
