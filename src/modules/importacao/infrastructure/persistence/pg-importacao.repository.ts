/**
 * PgImportacaoRepository — SQL puro para o aggregate Importacao.
 *
 * Operações:
 *   • save() — INSERT inicial (status='pendente').
 *   • update() — UPDATE total (transição de estado).
 *   • bumpProgress() — UPDATE incremental para contadores. Race-free
 *     porque usa += no DB; vários workers (futuro) podem atualizar
 *     simultaneamente sem perder atualizações.
 *   • findById() / listRecent() — leituras.
 */
import { getDb } from '../../../../shared/database/index.js';
import { ValidationError } from '../../../../shared/kernel/error.js';
import { parseUUID } from '../../../../shared/kernel/uuid.js';
import type { UUID } from '../../../../shared/kernel/uuid.js';
import type { IImportacaoRepository } from '../../application/ports/importacao-repository.port.js';
import { Importacao } from '../../domain/importacao.js';
import { StatusImportacao } from '../../domain/status-importacao.js';
import type { StatusLiteral } from '../../domain/status-importacao.js';
import { TipoImportacao } from '../../domain/tipo-importacao.js';

interface ImportacaoRow extends Record<string, unknown> {
  readonly id: string;
  readonly tipo: string;
  readonly arquivo_nome: string;
  readonly sha256: string | null;
  readonly tamanho_bytes: string | null; // BIGINT
  readonly status: string;
  readonly iniciado_em: Date | null;
  readonly finalizado_em: Date | null;
  readonly linhas_lidas: string;
  readonly registros_emitidos: string;
  readonly erros_ignorados: string;
  readonly mensagem_erro: string | null;
  readonly created_at: Date;
  readonly updated_at: Date;
}

function bigToInt(value: string | null): number {
  return value === null ? 0 : Number.parseInt(value, 10);
}

function rowToAggregate(row: ImportacaoRow): Importacao {
  const idResult = parseUUID(row.id);
  if (idResult.kind === 'err') throw new ValidationError(`UUID inválido no DB: ${row.id}`);

  const tipoResult = TipoImportacao.parse(row.tipo);
  if (tipoResult.kind === 'err') throw tipoResult.error;

  const statusResult = StatusImportacao.parseLiteral(row.status);
  if (statusResult.kind === 'err') throw statusResult.error;

  const status = buildStatus(statusResult.value, row);

  return Importacao.hydrate({
    id: idResult.value,
    tipo: tipoResult.value,
    arquivoNome: row.arquivo_nome,
    sha256: row.sha256,
    tamanhoBytes: row.tamanho_bytes !== null ? bigToInt(row.tamanho_bytes) : null,
    status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

function buildStatus(literal: StatusLiteral, row: ImportacaoRow): Importacao['status'] {
  switch (literal) {
    case 'pendente':
      return { kind: 'pendente', criadoEm: row.created_at };
    case 'lendo':
      if (!row.iniciado_em)
        throw new ValidationError(`Importacao ${row.id} em "lendo" sem iniciado_em`);
      return { kind: 'lendo', iniciadoEm: row.iniciado_em };
    case 'concluida':
      if (!row.iniciado_em || !row.finalizado_em) {
        throw new ValidationError(`Importacao ${row.id} em "concluida" sem timestamps`);
      }
      return {
        kind: 'concluida',
        iniciadoEm: row.iniciado_em,
        finalizadoEm: row.finalizado_em,
        linhasLidas: bigToInt(row.linhas_lidas),
        registrosEmitidos: bigToInt(row.registros_emitidos),
        errosIgnorados: bigToInt(row.erros_ignorados),
      };
    case 'falhou':
      if (!row.finalizado_em) {
        throw new ValidationError(`Importacao ${row.id} em "falhou" sem finalizado_em`);
      }
      return {
        kind: 'falhou',
        iniciadoEm: row.iniciado_em,
        finalizadoEm: row.finalizado_em,
        mensagemErro: row.mensagem_erro ?? 'erro desconhecido',
      };
  }
}

function extractStatusFields(s: Importacao['status']): {
  readonly literal: StatusLiteral;
  readonly iniciado_em: Date | null;
  readonly finalizado_em: Date | null;
  readonly linhas_lidas: number;
  readonly registros_emitidos: number;
  readonly erros_ignorados: number;
  readonly mensagem_erro: string | null;
} {
  switch (s.kind) {
    case 'pendente':
      return {
        literal: 'pendente',
        iniciado_em: null,
        finalizado_em: null,
        linhas_lidas: 0,
        registros_emitidos: 0,
        erros_ignorados: 0,
        mensagem_erro: null,
      };
    case 'lendo':
      return {
        literal: 'lendo',
        iniciado_em: s.iniciadoEm,
        finalizado_em: null,
        linhas_lidas: 0,
        registros_emitidos: 0,
        erros_ignorados: 0,
        mensagem_erro: null,
      };
    case 'concluida':
      return {
        literal: 'concluida',
        iniciado_em: s.iniciadoEm,
        finalizado_em: s.finalizadoEm,
        linhas_lidas: s.linhasLidas,
        registros_emitidos: s.registrosEmitidos,
        erros_ignorados: s.errosIgnorados,
        mensagem_erro: null,
      };
    case 'falhou':
      return {
        literal: 'falhou',
        iniciado_em: s.iniciadoEm,
        finalizado_em: s.finalizadoEm,
        linhas_lidas: 0,
        registros_emitidos: 0,
        erros_ignorados: 0,
        mensagem_erro: s.mensagemErro,
      };
  }
}

const SQL_INSERT = `
  INSERT INTO importacao (id, tipo, arquivo_nome, status, created_at, updated_at)
  VALUES ($1, $2, $3, 'pendente', $4, $5)
`;

const SQL_UPDATE = `
  UPDATE importacao
     SET sha256             = $2,
         tamanho_bytes      = $3,
         status             = $4,
         iniciado_em        = $5,
         finalizado_em      = $6,
         linhas_lidas       = $7,
         registros_emitidos = $8,
         erros_ignorados    = $9,
         mensagem_erro      = $10
   WHERE id = $1
`;

const SQL_BUMP = `
  UPDATE importacao
     SET linhas_lidas       = linhas_lidas       + $2,
         registros_emitidos = registros_emitidos + $3,
         erros_ignorados    = erros_ignorados    + $4
   WHERE id = $1
`;

const SQL_BY_ID = `
  SELECT id, tipo, arquivo_nome, sha256, tamanho_bytes, status,
         iniciado_em, finalizado_em, linhas_lidas, registros_emitidos,
         erros_ignorados, mensagem_erro, created_at, updated_at
    FROM importacao WHERE id = $1
`;

const SQL_LIST_RECENT = `
  SELECT id, tipo, arquivo_nome, sha256, tamanho_bytes, status,
         iniciado_em, finalizado_em, linhas_lidas, registros_emitidos,
         erros_ignorados, mensagem_erro, created_at, updated_at
    FROM importacao
   ORDER BY created_at DESC
   LIMIT $1
`;

export class PgImportacaoRepository implements IImportacaoRepository {
  public async save(imp: Importacao): Promise<void> {
    await getDb().query(SQL_INSERT, [
      imp.id,
      imp.tipo,
      imp.arquivoNome,
      imp.createdAt,
      imp.updatedAt,
    ]);
  }

  public async update(imp: Importacao): Promise<void> {
    const f = extractStatusFields(imp.status);
    await getDb().query(SQL_UPDATE, [
      imp.id,
      imp.sha256,
      imp.tamanhoBytes,
      f.literal,
      f.iniciado_em,
      f.finalizado_em,
      f.linhas_lidas,
      f.registros_emitidos,
      f.erros_ignorados,
      f.mensagem_erro,
    ]);
  }

  public async bumpProgress(
    id: UUID,
    delta: { readonly linhas: number; readonly registros: number; readonly erros: number },
  ): Promise<void> {
    await getDb().query(SQL_BUMP, [id, delta.linhas, delta.registros, delta.erros]);
  }

  public async findById(id: UUID): Promise<Importacao | null> {
    const result = await getDb().query<ImportacaoRow>(SQL_BY_ID, [id]);
    const row = result.rows[0];
    return row ? rowToAggregate(row) : null;
  }

  public async listRecent(limit: number): Promise<readonly Importacao[]> {
    const result = await getDb().query<ImportacaoRow>(SQL_LIST_RECENT, [limit]);
    return result.rows.map(rowToAggregate);
  }
}
