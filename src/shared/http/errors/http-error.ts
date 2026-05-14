/**
 * Mapeamento Result.fail / BaseError → HTTP response.
 *
 * Formato do payload de erro:
 *   {
 *     code: 'VALIDATION_ERROR',
 *     message: 'mensagem amigável',
 *     details: { campo: 'mensagem' },
 *     requestId: 'uuid-v7'
 *   }
 *
 * O middleware é o último de toda chain — captura erros lançados em
 * qualquer handler/middleware anterior.
 */
import type { NextFunction, Request, Response } from 'express';

import { getCurrentRequestId } from '../../kernel/async-context.js';
import { BaseError, isBaseError } from '../../kernel/error.js';
import { getLogger } from '../../logger/index.js';

interface ErrorPayload {
  readonly code: string;
  readonly message: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly requestId: string | null;
}

function buildPayload(err: BaseError): ErrorPayload {
  return {
    code: err.code,
    message: err.message,
    details: err.details,
    requestId: getCurrentRequestId(),
  };
}

function unknownToBaseError(err: unknown): BaseError {
  if (isBaseError(err)) return err;
  // Erro não classificado → 500 com mensagem genérica.
  const message = err instanceof Error ? err.message : 'Erro interno';
  return new (class extends BaseError {
    public readonly code = 'INTERNAL_ERROR';
    public readonly httpStatus = 500;
  })(message, { cause: err });
}

/** Middleware Express de erro — DEVE ser o último a ser registrado. */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const baseError = unknownToBaseError(err);
  const payload = buildPayload(baseError);

  getLogger().error(
    {
      err: baseError.toJSON(),
      method: req.method,
      url: req.originalUrl,
      cause: baseError.cause instanceof Error ? baseError.cause.message : undefined,
    },
    'http-error',
  );

  // Negociação de conteúdo: HTML para browsers, JSON para APIs.
  const accepts = req.accepts(['json', 'html']);
  if (accepts === 'html') {
    res.status(baseError.httpStatus).render('error', { error: payload });
    return;
  }

  res.status(baseError.httpStatus).type('application/problem+json').json(payload);
}

/** Handler 404 para rotas não casadas. Registrar ANTES do errorHandler. */
export function notFoundHandler(req: Request, res: Response, next: NextFunction): void {
  const accepts = req.accepts(['json', 'html']);
  const payload: ErrorPayload = {
    code: 'NOT_FOUND',
    message: `Rota não encontrada: ${req.method} ${req.originalUrl}`,
    details: {},
    requestId: getCurrentRequestId(),
  };
  if (accepts === 'html') {
    res.status(404).render('error', { error: payload });
  } else {
    res.status(404).type('application/problem+json').json(payload);
  }
  void next;
}
