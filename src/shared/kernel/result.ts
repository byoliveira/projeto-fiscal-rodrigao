/**
 * Result<T, E> — discriminated union para fluxos que podem falhar.
 *
 * Convenção do projeto: use cases retornam Result. Não usamos `throw`
 * para erros de negócio — apenas para erros de infra inesperados
 * (conexão caiu, bug em invariante, etc).
 *
 * O `kind` é exaustivo: `switch (result.kind)` força tratar ambos casos.
 */

export type Result<T, E> = ResultOk<T> | ResultErr<E>;

export interface ResultOk<T> {
  readonly kind: 'ok';
  readonly value: T;
}

export interface ResultErr<E> {
  readonly kind: 'err';
  readonly error: E;
}

export const ok = <T>(value: T): ResultOk<T> => ({ kind: 'ok', value });
export const err = <E>(error: E): ResultErr<E> => ({ kind: 'err', error });

export const isOk = <T, E>(r: Result<T, E>): r is ResultOk<T> => r.kind === 'ok';
export const isErr = <T, E>(r: Result<T, E>): r is ResultErr<E> => r.kind === 'err';

/** Transforma o valor de sucesso, preserva o erro. */
export function mapOk<T, U, E>(r: Result<T, E>, fn: (value: T) => U): Result<U, E> {
  return r.kind === 'ok' ? ok(fn(r.value)) : r;
}

/** Encadeia operações que retornam Result, abortando no primeiro erro. */
export function flatMap<T, U, E>(r: Result<T, E>, fn: (value: T) => Result<U, E>): Result<U, E> {
  return r.kind === 'ok' ? fn(r.value) : r;
}

/** Transforma o erro, preserva o valor. */
export function mapErr<T, E, F>(r: Result<T, E>, fn: (error: E) => F): Result<T, F> {
  return r.kind === 'err' ? err(fn(r.error)) : r;
}

/** Pattern-matching exaustivo. */
export function match<T, E, R>(
  r: Result<T, E>,
  branches: { readonly ok: (value: T) => R; readonly err: (error: E) => R },
): R {
  return r.kind === 'ok' ? branches.ok(r.value) : branches.err(r.error);
}

/** Desempacota o valor de sucesso ou lança o erro. Use só em testes / boot. */
export function unwrap<T, E>(r: Result<T, E>): T {
  if (r.kind === 'ok') return r.value;
  throw r.error instanceof Error ? r.error : new Error(`unwrap em err: ${String(r.error)}`);
}

/** Desempacota com fallback. */
export function unwrapOr<T, E>(r: Result<T, E>, fallback: T): T {
  return r.kind === 'ok' ? r.value : fallback;
}

/**
 * Junta N Results — se todos `ok`, retorna ok com array de valores.
 * Se algum `err`, retorna o primeiro erro encontrado.
 *
 * Útil para validar múltiplos campos antes de construir uma entidade.
 */
export function combine<T, E>(results: readonly Result<T, E>[]): Result<readonly T[], E> {
  const values: T[] = [];
  for (const r of results) {
    if (r.kind === 'err') return r;
    values.push(r.value);
  }
  return ok(values);
}

/** Versão assíncrona — sugar para Promise<Result<T,E>>. */
export type AsyncResult<T, E> = Promise<Result<T, E>>;
