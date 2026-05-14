/**
 * GET /health — readiness/liveness probe.
 *
 * Roda checks paralelos em pg + redis. Em qualquer falha retorna 503;
 * em sucesso, 200 com latências. Não consulta dados do app (apenas
 * conectividade), mantendo o endpoint barato.
 */
import { Router } from 'express';

import packageJson from '../../../package.json' with { type: 'json' };
import { getRedis } from '../../shared/cache/index.js';
import { getPool } from '../../shared/database/index.js';

interface CheckResult {
  readonly ok: boolean;
  readonly latencyMs: number;
  readonly error?: string;
}

async function checkPostgres(): Promise<CheckResult> {
  const t0 = performance.now();
  try {
    await getPool().query('SELECT 1');
    return { ok: true, latencyMs: Math.round(performance.now() - t0) };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - t0),
      error: err instanceof Error ? err.message : 'unknown',
    };
  }
}

async function checkRedis(): Promise<CheckResult> {
  const t0 = performance.now();
  try {
    const pong: string = await getRedis().ping();
    if (pong !== 'PONG') throw new Error(`PING inesperado: ${pong}`);
    return { ok: true, latencyMs: Math.round(performance.now() - t0) };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - t0),
      error: err instanceof Error ? err.message : 'unknown',
    };
  }
}

export function healthRouter(): Router {
  const router = Router();
  const bootStartedAt = performance.now();
  // package.json é JSON puro — o cast aqui é apenas para tipar a leitura.
  const version = (packageJson as { readonly version: string }).version;

  router.get('/health', async (_req, res) => {
    const [db, redis] = await Promise.all([checkPostgres(), checkRedis()]);
    const allOk = db.ok && redis.ok;

    res.status(allOk ? 200 : 503).json({
      status: allOk ? 'ok' : 'fail',
      version,
      uptimeSeconds: Math.round((performance.now() - bootStartedAt) / 1_000),
      checks: { db, redis },
    });
  });

  return router;
}
