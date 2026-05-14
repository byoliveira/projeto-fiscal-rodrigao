/**
 * ToleranciaCentavos — limite de diferença monetária aceito na
 * conciliação SEFAZ × SPED, expresso em centavos (BIGINT inteiro).
 *
 * Por que centavos:
 *   • Postgres BIGINT é exato; NUMERIC é exato mas mais lento e
 *     pesado para comparações.
 *   • Float é proibido em fiscal (drift acumulativo em totalizadores).
 *   • Valores fiscais brasileiros cabem em 2 casas decimais.
 */
import type { Brand } from '../../../../shared/kernel/branded.js';
import { ValidationError } from '../../../../shared/kernel/error.js';
import { err, ok } from '../../../../shared/kernel/result.js';
import type { Result } from '../../../../shared/kernel/result.js';

export type ToleranciaCentavos = Brand<number, 'ToleranciaCentavos'>;

export const ToleranciaCentavos = {
  /** Padrão: 1 centavo (== R$ 0,01). */
  default(): ToleranciaCentavos {
    return 1 as ToleranciaCentavos;
  },

  parse(input: unknown): Result<ToleranciaCentavos, ValidationError> {
    if (typeof input !== 'number' || !Number.isInteger(input)) {
      return err(
        new ValidationError('Tolerância deve ser inteiro de centavos', {
          details: { recebido: input },
        }),
      );
    }
    if (input < 0) {
      return err(
        new ValidationError('Tolerância não pode ser negativa', { details: { recebido: input } }),
      );
    }
    if (input > 1_000_000) {
      // 1M centavos = R$ 10.000 — limite arbitrário para evitar input absurdo
      return err(
        new ValidationError('Tolerância máxima é 1.000.000 centavos (R$ 10.000,00)', {
          details: { recebido: input },
        }),
      );
    }
    return ok(input as ToleranciaCentavos);
  },

  /** Converte de BRL string ("0,01") para centavos. */
  parseFromBrlString(input: string): Result<ToleranciaCentavos, ValidationError> {
    const normalized = input.trim().replace(/\./g, '').replace(',', '.');
    const asNumber = Number.parseFloat(normalized);
    if (Number.isNaN(asNumber)) {
      return err(new ValidationError(`Valor BRL inválido: "${input}"`, { details: { input } }));
    }
    return ToleranciaCentavos.parse(Math.round(asNumber * 100));
  },
};
