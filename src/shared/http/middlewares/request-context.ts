/**
 * Middleware que cria um RequestContext para cada request e o
 * propaga via AsyncLocalStorage durante TODO o ciclo do request.
 *
 * Side effects desejados:
 *   • requestId disponível em qualquer log (via logger mixin)
 *   • requestId no response header `x-request-id` (correlação cliente/servidor)
 *   • aceita `x-request-id` vindo do cliente para tracing distribuído
 */
import type { NextFunction, Request, Response } from 'express';

import { runWithRequestContext } from '../../kernel/async-context.js';
import { parseUUID, uuidV7 } from '../../kernel/uuid.js';

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const headerValue = req.header('x-request-id');
  const fromClient = headerValue ? parseUUID(headerValue) : null;
  const requestId = fromClient?.kind === 'ok' ? fromClient.value : uuidV7();

  res.setHeader('x-request-id', requestId);

  void runWithRequestContext(
    {
      requestId,
      startedAt: performance.now(),
      path: req.path,
      method: req.method,
    },
    async () => {
      await new Promise<void>((resolve) => {
        res.on('finish', resolve);
        res.on('close', resolve);
        next();
      });
    },
  );
}
