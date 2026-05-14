/**
 * BeneficioFiscal — discriminated union representando se a empresa
 * adere a algum benefício estadual (ex: COMPETE Atacadista no ES).
 *
 * Por ser DU, é impossível ter `kind: 'compete-atacadista'` sem
 * que o restante do projeto trate o caso — `switch` exaustivo
 * acusa em compile-time.
 *
 * Novos benefícios são adicionados como novos `kind` literais.
 */
import { ValidationError } from '../../../../shared/kernel/error.js';
import { err, ok } from '../../../../shared/kernel/result.js';
import type { Result } from '../../../../shared/kernel/result.js';

export type BeneficioFiscal = { readonly kind: 'sem' } | { readonly kind: 'compete-atacadista' };

export const TIPOS_BENEFICIO = ['sem', 'compete-atacadista'] as const;
export type TipoBeneficio = (typeof TIPOS_BENEFICIO)[number];

export const BeneficioFiscal = {
  sem(): BeneficioFiscal {
    return { kind: 'sem' };
  },

  competeAtacadista(): BeneficioFiscal {
    return { kind: 'compete-atacadista' };
  },

  parse(input: unknown): Result<BeneficioFiscal, ValidationError> {
    if (typeof input !== 'string') {
      return err(
        new ValidationError('Benefício fiscal deve ser string', { details: { recebido: input } }),
      );
    }
    switch (input) {
      case 'sem':
        return ok({ kind: 'sem' });
      case 'compete-atacadista':
        return ok({ kind: 'compete-atacadista' });
      default:
        return err(
          new ValidationError(`Benefício fiscal desconhecido: "${input}"`, {
            details: { validos: TIPOS_BENEFICIO },
          }),
        );
    }
  },

  /** Serializa como string para persistência. */
  toDbValue(b: BeneficioFiscal): TipoBeneficio {
    return b.kind;
  },

  /** Rótulo amigável para UI. */
  label(b: BeneficioFiscal): string {
    switch (b.kind) {
      case 'sem':
        return 'Sem benefício fiscal';
      case 'compete-atacadista':
        return 'COMPETE Atacadista (ES)';
    }
  },
};
