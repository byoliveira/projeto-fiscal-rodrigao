/**
 * Hierarquia de erros do domínio.
 *
 * Erros de DOMÍNIO/APLICAÇÃO viajam dentro de Result.err e estendem
 * `BaseError`. O middleware de erro HTTP mapeia para o status correto
 * via a propriedade `httpStatus`.
 *
 * Erros de INFRA (conexão, timeout) podem ser `throw` e cair no handler
 * global como 500. Não os capture só para empacotar em Result a menos
 * que o domínio precise diferenciar a causa.
 */

export abstract class BaseError extends Error {
  public abstract readonly code: string;
  public abstract readonly httpStatus: number;
  public readonly details: Readonly<Record<string, unknown>>;
  public override readonly cause?: unknown;

  public constructor(
    message: string,
    options: {
      readonly details?: Readonly<Record<string, unknown>>;
      readonly cause?: unknown;
    } = {},
  ) {
    super(message);
    this.name = new.target.name;
    this.details = options.details ?? {};
    if (options.cause !== undefined) this.cause = options.cause;
    if (typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(this, new.target);
    }
  }

  public toJSON(): {
    readonly name: string;
    readonly code: string;
    readonly message: string;
    readonly httpStatus: number;
    readonly details: Readonly<Record<string, unknown>>;
  } {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      httpStatus: this.httpStatus,
      details: this.details,
    };
  }
}

// ─────────────────────────────────────────────────────────────────
// Erros canônicos — use estes ao invés de criar variantes ad-hoc.
// ─────────────────────────────────────────────────────────────────

/** Entrada inválida (400). Use para validação de payload/parâmetros. */
export class ValidationError extends BaseError {
  public readonly code = 'VALIDATION_ERROR';
  public readonly httpStatus = 400;
  public constructor(
    message: string,
    options?: { readonly details?: Readonly<Record<string, unknown>>; readonly cause?: unknown },
  ) {
    super(message, options);
  }
}

/** Recurso não encontrado (404). */
export class NotFoundError extends BaseError {
  public readonly code = 'NOT_FOUND';
  public readonly httpStatus = 404;
  public constructor(
    message: string,
    options?: { readonly details?: Readonly<Record<string, unknown>>; readonly cause?: unknown },
  ) {
    super(message, options);
  }
}

/** Conflito de estado (409). Ex: duplicate key, versão otimista. */
export class ConflictError extends BaseError {
  public readonly code = 'CONFLICT';
  public readonly httpStatus = 409;
  public constructor(
    message: string,
    options?: { readonly details?: Readonly<Record<string, unknown>>; readonly cause?: unknown },
  ) {
    super(message, options);
  }
}

/** Operação não autorizada (403). Distinto de "não autenticado" (401). */
export class ForbiddenError extends BaseError {
  public readonly code = 'FORBIDDEN';
  public readonly httpStatus = 403;
  public constructor(
    message: string,
    options?: { readonly details?: Readonly<Record<string, unknown>>; readonly cause?: unknown },
  ) {
    super(message, options);
  }
}

/** Invariante de domínio violada (422 Unprocessable Entity). */
export class DomainError extends BaseError {
  public readonly code = 'DOMAIN_ERROR';
  public readonly httpStatus = 422;
  public constructor(
    message: string,
    options?: { readonly details?: Readonly<Record<string, unknown>>; readonly cause?: unknown },
  ) {
    super(message, options);
  }
}

/** Erro de infraestrutura — banco, rede, fila etc (500). */
export class InfraError extends BaseError {
  public readonly code = 'INFRA_ERROR';
  public readonly httpStatus = 500;
  public constructor(
    message: string,
    options?: { readonly details?: Readonly<Record<string, unknown>>; readonly cause?: unknown },
  ) {
    super(message, options);
  }
}

/** Type guard útil em handlers de erro HTTP. */
export function isBaseError(value: unknown): value is BaseError {
  return value instanceof BaseError;
}
