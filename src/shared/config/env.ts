import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

// Carrega .env (ignorado em prod onde envs vêm do orchestrator)
loadDotenv({ override: false });

// ─────────────────────────────────────────────────────────────────
// Schema das variáveis de ambiente. Toda env do app passa por aqui.
// Falha rápida no boot se algo estiver faltando ou mal formatado.
// ─────────────────────────────────────────────────────────────────

const portSchema = z.coerce.number().int().min(1).max(65_535);
const boolFromString = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => (typeof v === 'boolean' ? v : v === 'true' || v === '1'));

export const envSchema = z.object({
  // ── App ─────────────────────────────────────────────────────────
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: portSchema.default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // ── Postgres ────────────────────────────────────────────────────
  PGHOST: z.string().min(1).default('localhost'),
  PGPORT: portSchema.default(5432),
  PGUSER: z.string().min(1),
  PGPASSWORD: z.string().min(1),
  PGDATABASE: z.string().min(1),
  PG_POOL_MAX: z.coerce.number().int().min(1).max(200).default(10),
  PG_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(100).default(30_000),
  PG_SSL: boolFromString.default(false),

  // ── Redis ───────────────────────────────────────────────────────
  REDIS_URL: z
    .string()
    .url()
    .refine((u) => u.startsWith('redis://') || u.startsWith('rediss://'), {
      message: 'REDIS_URL deve começar com redis:// ou rediss://',
    }),

  // ── Sessão ──────────────────────────────────────────────────────
  SESSION_SECRET: z
    .string()
    .min(32, 'SESSION_SECRET deve ter ao menos 32 caracteres')
    .refine(
      (s) => s !== 'change-me-in-production-please' || process.env['NODE_ENV'] !== 'production',
      {
        message: 'SESSION_SECRET padrão não pode ser usado em produção',
      },
    ),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(60).default(86_400),

  // ── Uploads ─────────────────────────────────────────────────────
  UPLOAD_MAX_BYTES: z.coerce.number().int().min(1024).default(524_288_000),
  UPLOAD_TMP_DIR: z.string().min(1).default('./tmp/uploads'),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/**
 * Carrega e valida as envs UMA vez. Em caso de erro, imprime
 * mensagem legível e encerra o processo com código 1.
 */
export function loadEnv(): Env {
  if (cached) return cached;

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  • ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    console.error(`\n[env] Configuração inválida:\n${issues}\n`);
    process.exit(1);
  }

  cached = parsed.data;
  return cached;
}

/** Reset interno — apenas para testes. */
export function _resetEnvCache(): void {
  cached = undefined;
}
