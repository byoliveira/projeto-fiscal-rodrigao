/**
 * Pool Postgres compartilhado.
 *
 * Lifecycle:
 *   • `initPool()` — chamado UMA vez no bootstrap.
 *   • `getPool()` — usado por repositórios; lança se não inicializado.
 *   • `closePool()` — chamado no graceful shutdown.
 *
 * Configuração crítica:
 *   • `statement_timeout` — protege contra queries patológicas.
 *   • `idle_in_transaction_session_timeout` — evita transações esquecidas
 *     bloqueando linhas (vazamento clássico em código que esquece COMMIT).
 *   • `application_name` — identifica conexões em `pg_stat_activity`.
 */
import { Pool, type PoolConfig } from 'pg';

import { loadEnv } from '../config/env.js';
import { InfraError } from '../kernel/error.js';

let pool: Pool | undefined;

export function initPool(): Pool {
  if (pool) return pool;

  const env = loadEnv();
  const config: PoolConfig = {
    host: env.PGHOST,
    port: env.PGPORT,
    user: env.PGUSER,
    password: env.PGPASSWORD,
    database: env.PGDATABASE,
    max: env.PG_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: env.PG_STATEMENT_TIMEOUT_MS,
    idle_in_transaction_session_timeout: 60_000,
    application_name: 'rodrigao-fiscal',
    ssl: env.PG_SSL ? { rejectUnauthorized: false } : false,
  };

  pool = new Pool(config);

  // Listener obrigatório: sem ele, erros em clients idle crasham o processo.
  pool.on('error', (err) => {
    // O ideal é logar via pino, mas o logger pode estar inicializando.
    // Em produção este erro é raro e indica conexão derrubada pelo servidor.
    console.error('[pg] erro em client idle:', err.message);
  });

  return pool;
}

export function getPool(): Pool {
  if (!pool) throw new InfraError('Pool Postgres não inicializado — chame initPool() no boot');
  return pool;
}

export async function closePool(): Promise<void> {
  if (!pool) return;
  await pool.end();
  pool = undefined;
}
