/**
 * Schema Zod do form de criar configuração.
 *
 * Coerce de strings (vindas de HTML form) para int/bool. Erros do
 * Zod são traduzidos em ValidationError no controller para uniformizar
 * a resposta com o resto do app.
 */
import { z } from 'zod';

import { RAMOS_EMPRESA } from '../../domain/value-objects/ramo-empresa.js';

const checkboxToBool = z
  .union([z.literal('on'), z.literal('true'), z.literal('1'), z.undefined(), z.null()])
  .transform((v) => v === 'on' || v === 'true' || v === '1');

export const criarConfiguracaoSchema = z.object({
  mes: z.coerce.number().int().min(1).max(12),
  ano: z.coerce.number().int().min(2000).max(2100),
  uf: z.string().regex(/^[0-9]{2}$/, 'Código IBGE da UF deve ter 2 dígitos'),
  ramo: z.enum(RAMOS_EMPRESA),
  beneficioFiscal: z.enum(['sem', 'compete-atacadista']),
  toleranciaCentavos: z.coerce.number().int().min(0).max(1_000_000),
  validarUf: checkboxToBool,
  alerta2000: checkboxToBool,
});

export type CriarConfiguracaoForm = z.infer<typeof criarConfiguracaoSchema>;
