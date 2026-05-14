/**
 * Contexto async-local propagado por toda a request.
 *
 * Usado por:
 *   • logger (anexar requestId em todos os logs do request)
 *   • database/transaction (rotear queries para o client da tx atual)
 *
 * Vantagem do AsyncLocalStorage: nenhum parâmetro extra atravessa
 * camadas só para carregar o request-id ou o tx-client. O "contexto"
 * fica disponível em qualquer nível da pilha de chamadas async.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import type { UUID } from './uuid.js';

export interface RequestContext {
  readonly requestId: UUID;
  readonly startedAt: number;
  readonly path: string;
  readonly method: string;
}

const requestStorage = new AsyncLocalStorage<RequestContext>();

/** Roda `fn` com o contexto fornecido como contexto async-local. */
export async function runWithRequestContext<T>(
  ctx: RequestContext,
  fn: () => Promise<T>,
): Promise<T> {
  return requestStorage.run(ctx, fn);
}

/** Retorna o contexto atual, ou undefined fora de um request. */
export function getRequestContext(): RequestContext | undefined {
  return requestStorage.getStore();
}

/** Retorna o requestId atual, ou null se fora de um request (e.g. job worker). */
export function getCurrentRequestId(): UUID | null {
  return requestStorage.getStore()?.requestId ?? null;
}
