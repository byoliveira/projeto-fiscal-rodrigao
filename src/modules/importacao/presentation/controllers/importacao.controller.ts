/**
 * ImportacaoController — endpoints HTTP do contexto Importacao.
 *
 *   GET  /importar                 → form drag-drop
 *   POST /importacoes/:tipo        → multipart upload (busboy)
 *   GET  /importacoes/:id          → JSON do estado atual
 *   GET  /importacoes/:id/eventos  → SSE com poll do DB
 *
 * Multipart com busboy:
 *   • Limite `fileSize` vem de UPLOAD_MAX_BYTES.
 *   • Apenas 1 arquivo por request.
 *   • Stream passa direto para o use case — sem buffer em memória.
 *
 * SSE:
 *   • Polling do DB a cada 500ms (suficiente para UI fluida).
 *   • Encerra quando status é terminal ou cliente desconecta.
 */
import busboy from 'busboy';
import type { NextFunction, Request, Response } from 'express';

import { loadEnv } from '../../../../shared/config/env.js';
import { ValidationError } from '../../../../shared/kernel/error.js';
import { parseUUID } from '../../../../shared/kernel/uuid.js';
import type { UUID } from '../../../../shared/kernel/uuid.js';
import type { ImportarArquivoUseCase } from '../../application/use-cases/importar-arquivo.use-case.js';
import type {
  ListarImportacoesRecentesUseCase,
  ObterImportacaoUseCase,
} from '../../application/use-cases/obter-importacao.use-case.js';
import { UploadInvalidoError } from '../../domain/errors.js';
import type { Importacao } from '../../domain/importacao.js';
import { StatusImportacao } from '../../domain/status-importacao.js';
import { TipoImportacao } from '../../domain/tipo-importacao.js';
import type { TipoImportacao as TipoImp } from '../../domain/tipo-importacao.js';

interface UploadResult {
  readonly tipo: TipoImp;
  readonly arquivoNome: string;
  readonly stream: NodeJS.ReadableStream;
}

async function parseMultipart(req: Request, tipo: TipoImp): Promise<UploadResult> {
  const env = loadEnv();
  const bb = busboy({
    headers: req.headers,
    limits: { files: 1, fileSize: env.UPLOAD_MAX_BYTES },
  });

  return new Promise<UploadResult>((resolve, reject) => {
    let resolved = false;

    bb.on('file', (_field, file, info) => {
      if (resolved) return;
      const arquivoNome = info.filename.trim();
      if (!arquivoNome) {
        reject(new UploadInvalidoError('Arquivo sem nome'));
        return;
      }
      file.on('limit', () => {
        reject(
          new UploadInvalidoError(
            `Arquivo excede o limite de ${String(env.UPLOAD_MAX_BYTES)} bytes`,
          ),
        );
      });
      resolved = true;
      resolve({ tipo, arquivoNome, stream: file });
    });

    bb.on('error', reject);
    bb.on('finish', () => {
      if (!resolved) reject(new UploadInvalidoError('Nenhum arquivo no upload'));
    });

    req.pipe(bb);
  });
}

function importacaoToJson(imp: Importacao): Record<string, unknown> {
  return {
    id: imp.id,
    tipo: imp.tipo,
    arquivoNome: imp.arquivoNome,
    sha256: imp.sha256,
    tamanhoBytes: imp.tamanhoBytes,
    status: imp.status.kind,
    statusDetalhe: imp.status,
    isTerminal: StatusImportacao.isTerminal(imp.status),
    createdAt: imp.createdAt.toISOString(),
    updatedAt: imp.updatedAt.toISOString(),
  };
}

export class ImportacaoController {
  public constructor(
    private readonly importarUC: ImportarArquivoUseCase,
    private readonly obterUC: ObterImportacaoUseCase,
    private readonly listarUC: ListarImportacoesRecentesUseCase,
  ) {}

  /** GET /importar */
  public readonly mostrarForm = async (_req: Request, res: Response): Promise<void> => {
    const list = await this.listarUC.execute(10);
    const importacoes = list.kind === 'ok' ? list.value : [];
    res.render('importar/form', {
      title: 'Importar arquivos',
      active: 'importar',
      importacoes: importacoes.map(importacaoToJson),
    });
  };

  /** POST /importacoes/:tipo */
  public readonly upload = async (req: Request, res: Response): Promise<void> => {
    const tipoParsed = TipoImportacao.parse(req.params['tipo']);
    if (tipoParsed.kind === 'err') throw tipoParsed.error;

    const upload = await parseMultipart(req, tipoParsed.value);
    const result = await this.importarUC.execute({
      tipo: upload.tipo,
      arquivoNome: upload.arquivoNome,
      stream: upload.stream,
    });
    if (result.kind === 'err') throw result.error;

    const { importId } = result.value;
    res
      .status(202)
      .location(`/importacoes/${importId}`)
      .json({
        importId,
        eventsUrl: `/importacoes/${importId}/eventos`,
      });
  };

  /** GET /importacoes/:id */
  public readonly obter = async (req: Request, res: Response): Promise<void> => {
    const id = parseImportId(req);
    const result = await this.obterUC.execute(id);
    if (result.kind === 'err') throw result.error;
    res.json(importacaoToJson(result.value));
  };

  /**
   * GET /importacoes/:id/eventos — SSE.
   *
   * Polling de baixa frequência sobre o DB. Quando o status vira
   * terminal, emite "done" e fecha a conexão.
   */
  public readonly eventos = (req: Request, res: Response, _next: NextFunction): void => {
    const id = parseImportId(req);
    const intervalMs = 500;
    const heartbeatMs = 15_000;

    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();

    let closed = false;
    let lastSerialized = '';

    const tick = async (): Promise<void> => {
      if (closed) return;
      const result = await this.obterUC.execute(id);
      if (result.kind === 'err') {
        res.write(`event: error\ndata: ${JSON.stringify({ message: result.error.message })}\n\n`);
        cleanup();
        return;
      }
      const payload = importacaoToJson(result.value);
      const serialized = JSON.stringify(payload);
      if (serialized !== lastSerialized) {
        res.write(`event: progress\ndata: ${serialized}\n\n`);
        lastSerialized = serialized;
      }
      if (payload['isTerminal'] === true) {
        res.write(`event: done\ndata: ${serialized}\n\n`);
        cleanup();
      }
    };

    const pollHandle: NodeJS.Timeout = setInterval(() => {
      tick().catch(() => {
        cleanup();
      });
    }, intervalMs);
    const hbHandle: NodeJS.Timeout = setInterval(() => {
      if (!closed) res.write(': ping\n\n');
    }, heartbeatMs);

    function cleanup(): void {
      if (closed) return;
      closed = true;
      clearInterval(pollHandle);
      clearInterval(hbHandle);
      res.end();
    }

    req.on('close', cleanup);

    // Disparo imediato para reduzir latência inicial percebida.
    tick().catch(() => {
      cleanup();
    });
  };
}

function parseImportId(req: Request): UUID {
  const raw = req.params['id'];
  if (typeof raw !== 'string') throw new ValidationError('id ausente');
  const result = parseUUID(raw);
  if (result.kind === 'err') throw new ValidationError('id inválido');
  return result.value;
}
