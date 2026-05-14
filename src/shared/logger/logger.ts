/**
 * Logger pino estruturado.
 *
 * - Em produção: JSON puro (compatível com Loki/CloudWatch/Datadog).
 * - Em dev: pino-pretty (legível em terminal).
 * - requestId é anexado automaticamente quando há contexto async.
 *
 * Campos sensíveis (password, token, authorization, cookie) são
 * mascarados via `redact` antes de qualquer destino de log.
 */
import pino, { type Logger as PinoLogger } from 'pino';

import { loadEnv } from '../config/env.js';
import { getCurrentRequestId } from '../kernel/async-context.js';

let logger: PinoLogger | undefined;

export function initLogger(): PinoLogger {
  if (logger) return logger;

  const env = loadEnv();
  const isDev = env.NODE_ENV === 'development';

  const base: pino.LoggerOptions = {
    level: env.LOG_LEVEL,
    base: { app: 'rodrigao-fiscal', env: env.NODE_ENV },
    redact: {
      paths: [
        'password',
        'token',
        'authorization',
        'cookie',
        '*.password',
        '*.token',
        '*.authorization',
        'req.headers.authorization',
        'req.headers.cookie',
        'PGPASSWORD',
        'SESSION_SECRET',
      ],
      censor: '[REDACTED]',
    },
    mixin() {
      const requestId = getCurrentRequestId();
      return requestId !== null ? { requestId } : {};
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  };

  if (isDev) {
    logger = pino({
      ...base,
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss.l',
          ignore: 'pid,hostname,app,env',
          messageFormat: '{requestId} {msg}',
        },
      },
    });
  } else {
    logger = pino(base);
  }

  return logger;
}

export function getLogger(): PinoLogger {
  return logger ?? initLogger();
}

export type Logger = PinoLogger;
