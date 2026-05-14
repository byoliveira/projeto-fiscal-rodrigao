/**
 * Use case ImportarArquivo — orquestra um upload do começo ao fim.
 *
 * Fluxo:
 *   1. Cria Importacao(Pendente) e persiste imediatamente — o cliente
 *      recebe o ID antes do parsing começar.
 *   2. Em paralelo:
 *      a. Stream do upload é "tee-ado" através de um hash SHA-256
 *         (Transform pass-through) e medido em bytes.
 *      b. Parser consome o stream e chama writer.writeBatch a cada chunk.
 *   3. A cada batch processado, bumpProgress atualiza o DB. SSE consome
 *      do DB com poll curto (intervalo de 500ms padrão).
 *   4. Sucesso → concluir(stats). Erro → cleanup staging + falhar(msg).
 *
 * Decisões:
 *   • Hash em pass-through (não duplica bytes em memória).
 *   • COPY em lotes (não acumula em memória além do chunk).
 *   • TudoOuNada: em falha, staging do import_id é apagado para não
 *     deixar lixo. Outras importacoes ficam intactas (partitioning).
 */
import { createHash } from 'node:crypto';
import { Transform } from 'node:stream';

import { InfraError, ValidationError } from '../../../../shared/kernel/error.js';
import type { Result } from '../../../../shared/kernel/result.js';
import { err, ok } from '../../../../shared/kernel/result.js';
import type { UUID } from '../../../../shared/kernel/uuid.js';
import type {
  FiscalSourceParser,
  ParseStats,
} from '../../application/ports/fiscal-source-parser.port.js';
import { Importacao } from '../../domain/importacao.js';
import type { SefazNotaRecord } from '../../domain/sefaz-nota.js';
import type { SpedC100Record } from '../../domain/sped-c100.js';
import type { TipoImportacao } from '../../domain/tipo-importacao.js';
import type { IImportacaoRepository } from '../ports/importacao-repository.port.js';
import type { IStagingSefazWriter, IStagingSpedWriter } from '../ports/staging-writer.port.js';

export interface ImportarArquivoInput {
  readonly tipo: TipoImportacao;
  readonly arquivoNome: string;
  readonly stream: NodeJS.ReadableStream;
  /** Callback opcional para log/observabilidade. */
  readonly logger?: (event: string, data?: Record<string, unknown>) => void;
}

export interface ImportarArquivoOutput {
  readonly importId: UUID;
}

interface HashedStream {
  readonly stream: NodeJS.ReadableStream;
  /** Lê o hash + tamanho ao final do streaming. */
  readonly finish: () => { readonly sha256: string; readonly tamanhoBytes: number };
}

function withHashAndSize(input: NodeJS.ReadableStream): HashedStream {
  const hash = createHash('sha256');
  let bytes = 0;
  const tap = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      hash.update(chunk);
      bytes += chunk.length;
      cb(null, chunk);
    },
  });
  // pipe automaticamente conecta error events; consumimos via tap.
  input.pipe(tap);
  return {
    stream: tap,
    finish: () => ({ sha256: hash.digest('hex'), tamanhoBytes: bytes }),
  };
}

export class ImportarArquivoUseCase {
  public constructor(
    private readonly repo: IImportacaoRepository,
    private readonly spedParser: FiscalSourceParser<SpedC100Record>,
    private readonly sefazParser: FiscalSourceParser<SefazNotaRecord>,
    private readonly spedWriter: IStagingSpedWriter,
    private readonly sefazWriter: IStagingSefazWriter,
  ) {}

  /**
   * Cria a Importacao, retorna o ID imediatamente, e processa em
   * background (fire-and-forget). Erros do processamento são
   * capturados e persistidos como `status=falhou`.
   */
  public async execute(
    input: ImportarArquivoInput,
  ): Promise<Result<ImportarArquivoOutput, ValidationError>> {
    const arquivoNome = input.arquivoNome.trim();
    if (arquivoNome.length === 0) {
      return err(new ValidationError('arquivoNome é obrigatório'));
    }

    const imp = Importacao.criar({ tipo: input.tipo, arquivoNome });
    await this.repo.save(imp);

    // Background processing — não bloqueia o caller.
    void this.runProcessing(imp.id, input).catch((cause: unknown) => {
      // Última linha de defesa — runProcessing já trata erros, mas
      // garantimos que nenhuma exception escape sem log.
      input.logger?.('importacao.unexpected', {
        importId: imp.id,
        error: cause instanceof Error ? cause.message : String(cause),
      });
    });

    return ok({ importId: imp.id });
  }

  private async runProcessing(importId: UUID, input: ImportarArquivoInput): Promise<void> {
    const log = input.logger ?? ((): void => undefined);

    // Marca como "lendo"
    const current = await this.repo.findById(importId);
    if (!current) throw new InfraError(`importacao ${importId} sumiu antes do processamento`);
    const lendo = Importacao.iniciar(current, new Date());
    await this.repo.update(lendo);
    log('importacao.start', { importId, tipo: input.tipo });

    const hashed = withHashAndSize(input.stream);

    const onBatchSped = async (batch: readonly SpedC100Record[]): Promise<void> => {
      await this.spedWriter.writeBatch(importId, batch);
      await this.repo.bumpProgress(importId, { linhas: 0, registros: batch.length, erros: 0 });
    };
    const onBatchSefaz = async (batch: readonly SefazNotaRecord[]): Promise<void> => {
      await this.sefazWriter.writeBatch(importId, batch);
      await this.repo.bumpProgress(importId, { linhas: 0, registros: batch.length, erros: 0 });
    };

    let stats: ParseStats;
    try {
      switch (input.tipo) {
        case 'sped':
          stats = await this.spedParser.parse(hashed.stream as never, {
            onBatch: onBatchSped,
            sourceName: input.arquivoNome,
            onLineError: (lineNumber, error) => {
              log('importacao.lineError', { importId, lineNumber, message: error.message });
            },
          });
          break;
        case 'sefaz_atual':
        case 'sefaz_proximo':
          stats = await this.sefazParser.parse(hashed.stream as never, {
            onBatch: onBatchSefaz,
            sourceName: input.arquivoNome,
            onLineError: (rowNumber, error) => {
              log('importacao.lineError', { importId, rowNumber, message: error.message });
            },
          });
          break;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log('importacao.fail', { importId, message });
      // Cleanup staging para não deixar dados parciais
      await this.cleanupStaging(importId, input.tipo).catch(() => undefined);
      const found = await this.repo.findById(importId);
      if (found) {
        const falhou = Importacao.falhar(found, message, new Date());
        await this.repo.update(falhou);
      }
      return;
    }

    const { sha256, tamanhoBytes } = hashed.finish();
    const found = await this.repo.findById(importId);
    if (!found) throw new InfraError(`importacao ${importId} sumiu durante processamento`);
    const concluida = Importacao.concluir(found, {
      sha256,
      tamanhoBytes,
      linhasLidas: stats.linesRead,
      registrosEmitidos: stats.recordsEmitted,
      errosIgnorados: stats.errorsSkipped,
      finalizadoEm: new Date(),
    });
    await this.repo.update(concluida);
    log('importacao.done', {
      importId,
      linhas: stats.linesRead,
      registros: stats.recordsEmitted,
      erros: stats.errorsSkipped,
      duracaoMs: stats.durationMs,
    });
  }

  private async cleanupStaging(importId: UUID, tipo: TipoImportacao): Promise<void> {
    if (tipo === 'sped') {
      await this.spedWriter.cleanup(importId);
    } else {
      await this.sefazWriter.cleanup(importId);
    }
  }
}
