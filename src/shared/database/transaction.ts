/**
 * Unit of Work via AsyncLocalStorage.
 *
 * Repositórios obtêm seu executor de queries via `getDb()`:
 *   • Fora de uma transação: retorna o Pool (acquire-per-query).
 *   • Dentro de `unitOfWork(fn)`: retorna o client da tx atual,
 *     sem que o repository precise saber nada disso.
 *
 * Aninhamento: chamadas recursivas a `unitOfWork` reusam o client
 * existente e cria SAVEPOINTs, garantindo atomicidade sem deadlock
 * por tentar abrir 2 conexões na mesma cadeia async.
 *
 * Isolamento default: READ COMMITTED (default do Postgres). Para
 * SERIALIZABLE ou REPEATABLE READ, passar via opções.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import type { PoolClient } from 'pg';

import { InfraError } from '../kernel/error.js';

import { getPool } from './pool.js';

export type IsolationLevel = 'READ COMMITTED' | 'REPEATABLE READ' | 'SERIALIZABLE';

export interface UnitOfWorkOptions {
  readonly isolation?: IsolationLevel;
  readonly readOnly?: boolean;
}

/** Tipagem mínima que repositórios precisam — Pool e PoolClient implementam. */
export interface Queryable {
  // R é o shape da linha que o chamador afirma — padrão asymmetric do driver `pg`.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
  query<R extends Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<{ rows: R[]; rowCount: number | null }>;
}

interface TxFrame {
  readonly client: PoolClient;
  readonly depth: number;
}

const txStorage = new AsyncLocalStorage<TxFrame>();

/** Retorna o executor para a query atual: tx-client se em UoW, senão Pool. */
export function getDb(): Queryable {
  const frame = txStorage.getStore();
  return frame?.client ?? getPool();
}

/** Retorna true se estamos dentro de uma transação. */
export function inTransaction(): boolean {
  return txStorage.getStore() !== undefined;
}

/**
 * Executa `fn` em uma transação. Commit em sucesso, rollback em throw.
 *
 * Se já houver uma tx ativa, cria um SAVEPOINT — `fn` pode falhar
 * isoladamente sem abortar a tx externa.
 */
export async function unitOfWork<T>(
  fn: () => Promise<T>,
  options: UnitOfWorkOptions = {},
): Promise<T> {
  const parent = txStorage.getStore();

  if (parent) {
    return runSavepoint(parent, fn);
  }

  return runTopLevel(fn, options);
}

async function runTopLevel<T>(fn: () => Promise<T>, opts: UnitOfWorkOptions): Promise<T> {
  const client = await getPool().connect();
  const beginParts: string[] = ['BEGIN'];
  if (opts.isolation) beginParts.push(`ISOLATION LEVEL ${opts.isolation}`);
  if (opts.readOnly) beginParts.push('READ ONLY');

  try {
    await client.query(beginParts.join(' '));
    const result = await txStorage.run({ client, depth: 0 }, fn);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

async function runSavepoint<T>(parent: TxFrame, fn: () => Promise<T>): Promise<T> {
  const depth = parent.depth + 1;
  const sp = `sp_${String(depth)}`;
  await parent.client.query(`SAVEPOINT ${sp}`);
  try {
    const result = await txStorage.run({ client: parent.client, depth }, fn);
    await parent.client.query(`RELEASE SAVEPOINT ${sp}`);
    return result;
  } catch (err) {
    await parent.client.query(`ROLLBACK TO SAVEPOINT ${sp}`).catch(() => undefined);
    throw err;
  }
}

/** Acesso de baixo nível ao client da tx — uso raro (e.g., COPY streaming). */
export function getCurrentTxClient(): PoolClient {
  const frame = txStorage.getStore();
  if (!frame) {
    throw new InfraError('getCurrentTxClient chamado fora de unitOfWork');
  }
  return frame.client;
}
