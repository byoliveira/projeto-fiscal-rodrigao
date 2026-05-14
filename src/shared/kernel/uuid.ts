/**
 * UUID v7 — timestamp-first, ordenável.
 *
 * Layout (RFC 9562):
 *   • 48 bits: unix_ts_ms (timestamp em milissegundos)
 *   •  4 bits: version (0x7)
 *   • 12 bits: rand_a (aleatório)
 *   •  2 bits: variant (0b10)
 *   • 62 bits: rand_b (aleatório)
 *
 * Por que v7 em vez de v4:
 *   • PK em tabelas grandes: inserts seguem ordem de inserção, evita
 *     hot-spot e B-tree splits caros (v4 espalha pelo índice).
 *   • Ordenação por ID ≈ ordenação por tempo de criação.
 *   • Compatível com índices de paginação cursor-based.
 */
import { randomBytes } from 'node:crypto';

import type { Brand } from './branded.js';
import { ValidationError } from './error.js';
import { err, ok } from './result.js';
import type { Result } from './result.js';

export type UUID = Brand<string, 'UUID'>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Gera um UUID v7 usando o relógio do sistema + bytes aleatórios.
 *
 * Garantia de unicidade em alta cardinalidade: mesmo com 1M chamadas
 * no mesmo milissegundo, a colisão exige bater 74 bits de aleatório
 * (2^74 ≈ 1.9e22). Suficiente para o caso de uso.
 */
export function uuidV7(): UUID {
  const ms = BigInt(Date.now()); // 48 bits suficientes até ano 8921 d.C.
  const rand = randomBytes(10);

  // Bytes 0..5: timestamp (big-endian)
  const buf = Buffer.alloc(16);
  buf[0] = Number((ms >> 40n) & 0xffn);
  buf[1] = Number((ms >> 32n) & 0xffn);
  buf[2] = Number((ms >> 24n) & 0xffn);
  buf[3] = Number((ms >> 16n) & 0xffn);
  buf[4] = Number((ms >> 8n) & 0xffn);
  buf[5] = Number(ms & 0xffn);

  // Bytes 6..7: version (7) + rand_a (12 bits)
  buf.writeUInt8(0x70 | (rand.readUInt8(0) & 0x0f), 6);
  buf.writeUInt8(rand.readUInt8(1), 7);

  // Bytes 8..9: variant (10) + rand_b high
  buf.writeUInt8(0x80 | (rand.readUInt8(2) & 0x3f), 8);
  buf.writeUInt8(rand.readUInt8(3), 9);

  // Bytes 10..15: rand_b low
  for (let i = 0; i < 6; i++) {
    buf.writeUInt8(rand.readUInt8(4 + i), 10 + i);
  }

  const hex = buf.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` as UUID;
}

/** Valida um string como UUID (qualquer versão) e retorna branded. */
export function parseUUID(input: string): Result<UUID, ValidationError> {
  if (!UUID_PATTERN.test(input)) {
    return err(new ValidationError(`UUID inválido: "${input}"`, { details: { input } }));
  }
  return ok(input as UUID);
}

/** Extrai o timestamp (ms) de um UUID v7. Retorna null se não for v7. */
export function uuidV7Timestamp(uuid: UUID): number | null {
  const hex = uuid.replace(/-/g, '');
  const versionNibble = hex[12];
  if (versionNibble !== '7') return null;
  const tsHex = hex.slice(0, 12);
  return Number(BigInt(`0x${tsHex}`));
}
