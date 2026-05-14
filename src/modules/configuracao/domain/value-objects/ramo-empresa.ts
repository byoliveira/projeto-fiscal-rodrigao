/**
 * Ramo da empresa — enum literal usado para condicionar regras
 * fiscais (benefício COMPETE só faz sentido para Comércio Atacadista).
 *
 * Modelado como string union em vez de enum para evitar o overhead
 * de enums reais e permitir narrow exhaustivo via switch.
 */
import { ValidationError } from '../../../../shared/kernel/error.js';
import { err, ok } from '../../../../shared/kernel/result.js';
import type { Result } from '../../../../shared/kernel/result.js';

export const RAMOS_EMPRESA = ['Comércio Varejista', 'Comércio Atacadista', 'Indústria'] as const;

export type RamoEmpresa = (typeof RAMOS_EMPRESA)[number];

const RAMOS_SET = new Set<string>(RAMOS_EMPRESA);

export const RamoEmpresa = {
  parse(input: unknown): Result<RamoEmpresa, ValidationError> {
    if (typeof input !== 'string' || !RAMOS_SET.has(input)) {
      return err(
        new ValidationError('Ramo da empresa inválido', {
          details: { recebido: input, validos: RAMOS_EMPRESA },
        }),
      );
    }
    return ok(input as RamoEmpresa);
  },

  listar(): readonly RamoEmpresa[] {
    return RAMOS_EMPRESA;
  },
};
