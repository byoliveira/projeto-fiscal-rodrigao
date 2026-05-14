/**
 * Middleware de logging HTTP via pino-http. Loga 1 linha por request
 * com requestId, método, URL, status, duração.
 */
import { pinoHttp, type HttpLogger } from 'pino-http';

import { getCurrentRequestId } from '../../kernel/async-context.js';
import { getLogger } from '../../logger/index.js';

export function buildPinoHttpMiddleware(): HttpLogger {
  return pinoHttp({
    logger: getLogger(),
    customLogLevel(_req, res, err) {
      if (err !== undefined) return 'error';
      if (res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    customProps() {
      const requestId = getCurrentRequestId();
      return requestId !== null ? { requestId } : {};
    },
    serializers: {
      req(req: { method: string; url: string }) {
        return { method: req.method, url: req.url };
      },
      res(res: { statusCode: number }) {
        return { statusCode: res.statusCode };
      },
    },
  });
}
