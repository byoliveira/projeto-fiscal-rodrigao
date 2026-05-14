/**
 * Cliente Redis compartilhado.
 *
 * Usado para:
 *   • Sessão (connect-redis)
 *   • Cache de leituras pesadas (Fase 2.5+)
 *   • BullMQ (Marco 2) — usa sua própria connection separada.
 *
 * `lazyConnect: false` significa que a conexão é estabelecida no
 * primeiro comando — combinada com healthcheck no boot evita
 * surpresas tardias.
 */
import { Redis } from 'ioredis';

import { loadEnv } from '../config/env.js';
import { InfraError } from '../kernel/error.js';

let client: Redis | undefined;

export function initRedis(): Redis {
  if (client) return client;

  const env = loadEnv();
  client = new Redis(env.REDIS_URL, {
    keyPrefix: 'fiscal:',
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: false,
    connectTimeout: 5_000,
    retryStrategy(times) {
      // Backoff exponencial limitado a 5s
      return Math.min(times * 200, 5_000);
    },
    reconnectOnError(err) {
      // Reconecta em erro fatal de conexão; ignora ECONNRESET transitório
      return /READONLY|ETIMEDOUT/.test(err.message);
    },
  });

  client.on('error', (err) => {
    console.error('[redis] erro:', err.message);
  });

  return client;
}

export function getRedis(): Redis {
  if (!client) throw new InfraError('Cliente Redis não inicializado — chame initRedis() no boot');
  return client;
}

export async function closeRedis(): Promise<void> {
  if (!client) return;
  await client.quit();
  client = undefined;
}

// ─────────────────────────────────────────────────────────────────
// Helpers tipados para cache de leitura
// ─────────────────────────────────────────────────────────────────

/** Lê e desserializa um valor JSON do cache. Retorna null se ausente. */
export async function cacheGet<T>(key: string): Promise<T | null> {
  const raw = await getRedis().get(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    // Valor corrompido — apaga silenciosamente para forçar recompute.
    await getRedis().del(key);
    return null;
  }
}

/** Serializa em JSON e armazena com TTL opcional (segundos). */
export async function cacheSet(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  const payload = JSON.stringify(value);
  if (ttlSeconds !== undefined) {
    await getRedis().set(key, payload, 'EX', ttlSeconds);
  } else {
    await getRedis().set(key, payload);
  }
}

/** Remove uma chave do cache. */
export async function cacheDel(key: string): Promise<void> {
  await getRedis().del(key);
}
