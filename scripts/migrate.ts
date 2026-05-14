/**
 * Runner de migrations SQL puro.
 *
 * Comandos:
 *   tsx scripts/migrate.ts up                  → aplica todas as pendentes
 *   tsx scripts/migrate.ts down [n=1]          → reverte as N mais recentes
 *   tsx scripts/migrate.ts status              → mostra applied × pending
 *   tsx scripts/migrate.ts create <nome>       → gera 00X_<nome>.sql + .down.sql
 *
 * Garantias:
 *   - schema_migrations é bootstrap idempotente
 *   - pg_advisory_lock impede execução concorrente
 *   - Cada migration roda em sua própria transação (BEGIN/COMMIT/ROLLBACK)
 *   - Checksum SHA-256 detecta drift: migration aplicada não pode ser editada
 *   - Filename pattern: NNN_snake_name.sql / NNN_snake_name.down.sql
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Pool, type PoolClient } from 'pg';

import { loadEnv } from '../src/shared/config/env.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = resolve(__dirname, '..', 'migrations');

// Chave arbitrária e estável de 64 bits para pg_advisory_lock.
// Mantém-se a mesma entre runs para que duas execuções concorrentes se serializem.
const LOCK_KEY = '7426354897123';

const FILE_PATTERN = /^(\d{3,4})_([a-z0-9_]+?)(\.down)?\.sql$/;

interface Migration {
  readonly id: number;
  readonly name: string;
  readonly filename: string;
  readonly path: string;
  readonly checksum: string;
  readonly sql: string;
}

interface MigrationPair {
  readonly up: Migration;
  readonly down: Migration | undefined;
}

interface AppliedRow {
  readonly id: number;
  readonly filename: string;
  readonly checksum: string;
  readonly applied_at: Date;
  readonly duration_ms: number;
}

// ─────────────────────────────────────────────────────────────────
// Descoberta de migrations no disco
// ─────────────────────────────────────────────────────────────────

function readMigration(filename: string, isDown: boolean): Migration {
  const m = FILE_PATTERN.exec(filename);
  if (!m?.[1] || !m[2]) {
    throw new Error(`Migration "${filename}" não bate com NNN_nome[.down].sql`);
  }
  const id = Number.parseInt(m[1], 10);
  const name = m[2];
  const path = join(MIGRATIONS_DIR, filename);
  const sql = readFileSync(path, 'utf8');
  const checksum = createHash('sha256').update(sql).digest('hex').slice(0, 16);
  void isDown;
  return { id, name, filename, path, checksum, sql };
}

function discoverMigrations(): MigrationPair[] {
  let files: readonly string[];
  try {
    files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql'));
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'ENOENT') return [];
    throw err;
  }

  const ups = new Map<number, Migration>();
  const downs = new Map<number, Migration>();

  for (const f of files) {
    const m = FILE_PATTERN.exec(f);
    if (!m?.[1]) {
      throw new Error(`Migration "${f}" não bate com NNN_nome[.down].sql`);
    }
    const id = Number.parseInt(m[1], 10);
    const isDown = m[3] === '.down';
    const target = isDown ? downs : ups;
    if (target.has(id)) {
      const prev = target.get(id);
      throw new Error(
        `ID ${String(id)} duplicado: ${prev?.filename ?? '?'} vs ${f}. Cada ID deve ser único.`,
      );
    }
    target.set(id, readMigration(f, isDown));
  }

  const pairs: MigrationPair[] = [];
  for (const id of [...ups.keys()].sort((a, b) => a - b)) {
    const up = ups.get(id);
    if (!up) continue;
    pairs.push({ up, down: downs.get(id) });
  }
  return pairs;
}

// ─────────────────────────────────────────────────────────────────
// Estado no banco
// ─────────────────────────────────────────────────────────────────

async function ensureMigrationsTable(client: PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id           INTEGER PRIMARY KEY,
      filename     TEXT NOT NULL,
      checksum     TEXT NOT NULL,
      applied_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      duration_ms  INTEGER NOT NULL
    )
  `);
}

async function fetchApplied(client: PoolClient): Promise<readonly AppliedRow[]> {
  const r = await client.query<AppliedRow>(
    'SELECT id, filename, checksum, applied_at, duration_ms FROM schema_migrations ORDER BY id',
  );
  return r.rows;
}

async function withLock<T>(client: PoolClient, fn: () => Promise<T>): Promise<T> {
  await client.query('SELECT pg_advisory_lock($1::bigint)', [LOCK_KEY]);
  try {
    return await fn();
  } finally {
    await client.query('SELECT pg_advisory_unlock($1::bigint)', [LOCK_KEY]).catch(() => undefined);
  }
}

// ─────────────────────────────────────────────────────────────────
// Comandos
// ─────────────────────────────────────────────────────────────────

async function runUp(client: PoolClient): Promise<void> {
  await ensureMigrationsTable(client);
  const applied = new Map((await fetchApplied(client)).map((r) => [r.id, r]));
  const pairs = discoverMigrations();
  let count = 0;

  for (const { up } of pairs) {
    const prev = applied.get(up.id);
    if (prev) {
      if (prev.checksum !== up.checksum) {
        throw new Error(
          `Drift em ${up.filename}: checksum mudou após aplicada (db=${prev.checksum} disk=${up.checksum}).\n` +
            `Migrations imutáveis após aplicadas — crie uma nova migration para alterar o schema.`,
        );
      }
      continue;
    }

    const t0 = performance.now();
    await client.query('BEGIN');
    try {
      await client.query(up.sql);
      const elapsed = Math.round(performance.now() - t0);
      await client.query(
        'INSERT INTO schema_migrations (id, filename, checksum, duration_ms) VALUES ($1, $2, $3, $4)',
        [up.id, up.filename, up.checksum, elapsed],
      );
      await client.query('COMMIT');
      console.warn(`[up]   ${up.filename.padEnd(48)} ${String(elapsed).padStart(5)}ms`);
      count++;
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(
        `Falha em ${up.filename}: ${err instanceof Error ? err.message : String(err)}`,
        { cause: err },
      );
    }
  }

  console.warn(count === 0 ? '[up]   nada para aplicar' : `[up]   ${String(count)} aplicada(s)`);
}

async function runDown(client: PoolClient, steps: number): Promise<void> {
  if (!Number.isInteger(steps) || steps < 1) {
    throw new Error(`steps inválido: ${String(steps)}. Use um inteiro >= 1.`);
  }
  await ensureMigrationsTable(client);
  const applied = await fetchApplied(client);
  if (applied.length === 0) {
    console.warn('[down] nada aplicado');
    return;
  }
  const toRevert = [...applied].reverse().slice(0, steps);
  const pairs = new Map(discoverMigrations().map((p) => [p.up.id, p]));

  for (const row of toRevert) {
    const pair = pairs.get(row.id);
    if (!pair) {
      throw new Error(
        `Não achei arquivos para ${row.filename}. Não posso reverter sem o .sql/.down.sql.`,
      );
    }
    if (!pair.down) {
      throw new Error(
        `Sem .down.sql para ${pair.up.filename}. Crie o arquivo para permitir rollback.`,
      );
    }

    const t0 = performance.now();
    await client.query('BEGIN');
    try {
      await client.query(pair.down.sql);
      await client.query('DELETE FROM schema_migrations WHERE id = $1', [row.id]);
      await client.query('COMMIT');
      const elapsed = Math.round(performance.now() - t0);
      console.warn(`[down] ${pair.down.filename.padEnd(48)} ${String(elapsed).padStart(5)}ms`);
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(
        `Falha em ${pair.down.filename}: ${err instanceof Error ? err.message : String(err)}`,
        { cause: err },
      );
    }
  }
}

async function runStatus(client: PoolClient): Promise<void> {
  await ensureMigrationsTable(client);
  const applied = new Map((await fetchApplied(client)).map((r) => [r.id, r]));
  const pairs = discoverMigrations();

  const allIds = new Set<number>([...applied.keys(), ...pairs.map((p) => p.up.id)]);
  const rows: string[] = [];
  rows.push(
    '  ID   STATUS    FILENAME                                 APPLIED AT             DURATION',
  );
  rows.push(
    '  ───  ────────  ───────────────────────────────────────  ─────────────────────  ────────',
  );

  for (const id of [...allIds].sort((a, b) => a - b)) {
    const a = applied.get(id);
    const p = pairs.find((x) => x.up.id === id);
    const filename = p?.up.filename ?? a?.filename ?? '?';
    if (a && p) {
      const drift = a.checksum !== p.up.checksum ? ' DRIFT!' : '';
      rows.push(
        `  ${String(id).padStart(3)}  applied   ${filename.padEnd(40)} ${a.applied_at.toISOString()}  ${String(a.duration_ms).padStart(5)}ms${drift}`,
      );
    } else if (a) {
      rows.push(
        `  ${String(id).padStart(3)}  applied*  ${filename.padEnd(40)} ${a.applied_at.toISOString()}  ${String(a.duration_ms).padStart(5)}ms  (arquivo ausente!)`,
      );
    } else {
      rows.push(
        `  ${String(id).padStart(3)}  pending   ${filename.padEnd(40)} ${''.padEnd(21)}  ${''.padStart(7)}`,
      );
    }
  }

  console.warn(rows.join('\n'));
}

function runCreate(name: string): void {
  if (!/^[a-z][a-z0-9_]*$/.test(name)) {
    throw new Error(`Nome inválido "${name}". Use snake_case minúsculo (ex: add_users_table).`);
  }
  const existing = discoverMigrations();
  const nextId = (existing[existing.length - 1]?.up.id ?? 0) + 1;
  const prefix = String(nextId).padStart(3, '0');
  const upFile = join(MIGRATIONS_DIR, `${prefix}_${name}.sql`);
  const downFile = join(MIGRATIONS_DIR, `${prefix}_${name}.down.sql`);
  const banner = `-- ${prefix}_${name}\n-- Criada em ${new Date().toISOString()}\n\n`;
  writeFileSync(upFile, banner, { flag: 'wx' });
  writeFileSync(downFile, banner, { flag: 'wx' });
  console.warn(`criado: ${upFile}`);
  console.warn(`criado: ${downFile}`);
}

// ─────────────────────────────────────────────────────────────────
// Entrypoint
// ─────────────────────────────────────────────────────────────────

type Command = 'up' | 'down' | 'status' | 'create';

function parseCommand(arg: string | undefined): Command {
  switch (arg) {
    case 'up':
    case 'down':
    case 'status':
    case 'create':
      return arg;
    default:
      throw new Error(
        `Comando inválido: ${String(arg)}. Use up | down [n] | status | create <nome>.`,
      );
  }
}

async function main(): Promise<void> {
  const cmd = parseCommand(process.argv[2]);

  // 'create' não precisa de banco
  if (cmd === 'create') {
    const name = process.argv[3];
    if (!name) throw new Error('Uso: migrate create <nome_snake_case>');
    runCreate(name);
    return;
  }

  const env = loadEnv();
  const pool = new Pool({
    host: env.PGHOST,
    port: env.PGPORT,
    user: env.PGUSER,
    password: env.PGPASSWORD,
    database: env.PGDATABASE,
    max: 1,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 60_000,
  });

  try {
    const client = await pool.connect();
    try {
      await withLock(client, async () => {
        switch (cmd) {
          case 'up':
            await runUp(client);
            return;
          case 'down': {
            const steps = process.argv[3] ? Number.parseInt(process.argv[3], 10) : 1;
            await runDown(client, steps);
            return;
          }
          case 'status':
            await runStatus(client);
            return;
        }
      });
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  if (err instanceof Error) {
    console.error(`[migrate] ${err.message}`);
    if (process.env['DEBUG']) console.error(err.stack);
  } else {
    console.error('[migrate] erro inesperado:', err);
  }
  process.exit(1);
});
