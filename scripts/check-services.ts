/**
 * Smoke-test: valida que a app consegue se conectar ao Postgres e ao Redis.
 * Roda no DoD da Fase 1.2 e também é útil em CI antes dos testes de integração.
 *
 * Uso: `npx tsx scripts/check-services.ts`
 * Saída: exit 0 se ambos respondem, exit 1 caso contrário.
 */
import { Redis } from 'ioredis';
import { Pool } from 'pg';

import { loadEnv } from '../src/shared/config/env.js';

interface ServiceStatus {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
  readonly elapsedMs: number;
}

async function checkPostgres(): Promise<ServiceStatus> {
  const env = loadEnv();
  const t0 = performance.now();
  const pool = new Pool({
    host: env.PGHOST,
    port: env.PGPORT,
    user: env.PGUSER,
    password: env.PGPASSWORD,
    database: env.PGDATABASE,
    max: 1,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
  });
  try {
    const result = await pool.query<{ version: string; now: string }>(
      'SELECT version() AS version, now()::text AS now',
    );
    const row = result.rows[0];
    if (!row) throw new Error('SELECT vazio');
    const version = row.version.split(' ').slice(0, 2).join(' ');
    return {
      name: 'postgres',
      ok: true,
      detail: `${version} @ ${env.PGHOST}:${String(env.PGPORT)}/${env.PGDATABASE}`,
      elapsedMs: Math.round(performance.now() - t0),
    };
  } catch (err) {
    return {
      name: 'postgres',
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
      elapsedMs: Math.round(performance.now() - t0),
    };
  } finally {
    await pool.end();
  }
}

async function checkRedis(): Promise<ServiceStatus> {
  const env = loadEnv();
  const t0 = performance.now();
  const client = new Redis(env.REDIS_URL, {
    connectTimeout: 5_000,
    maxRetriesPerRequest: 1,
    lazyConnect: true,
  });
  try {
    await client.connect();
    const pong: string = await client.ping();
    if (pong !== 'PONG') throw new Error(`PING retornou "${pong}"`);
    const info = await client.info('server');
    const versionMatch = /redis_version:([0-9.]+)/.exec(info);
    const version = versionMatch?.[1] ?? 'unknown';
    return {
      name: 'redis',
      ok: true,
      detail: `redis v${version} @ ${env.REDIS_URL}`,
      elapsedMs: Math.round(performance.now() - t0),
    };
  } catch (err) {
    return {
      name: 'redis',
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
      elapsedMs: Math.round(performance.now() - t0),
    };
  } finally {
    client.disconnect();
  }
}

async function main(): Promise<void> {
  const results = await Promise.all([checkPostgres(), checkRedis()]);

  let allOk = true;
  for (const r of results) {
    const icon = r.ok ? 'OK ' : 'FAIL';
    const line = `[${icon}] ${r.name.padEnd(8)} ${String(r.elapsedMs).padStart(4)}ms  ${r.detail}`;
    if (r.ok) {
      console.warn(line);
    } else {
      console.error(line);
      allOk = false;
    }
  }

  process.exit(allOk ? 0 : 1);
}

main().catch((err: unknown) => {
  console.error('[check-services] erro inesperado:', err);
  process.exit(1);
});
