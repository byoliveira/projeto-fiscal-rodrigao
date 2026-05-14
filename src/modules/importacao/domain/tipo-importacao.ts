/**
 * TipoImportacao — distingue arquivos SPED, planilhas SEFAZ da
 * competência atual e planilhas SEFAZ do mês seguinte.
 *
 * SEFAZ exporta separadamente porque algumas notas autorizadas
 * no mês seguinte pertencem à competência auditada (nota emitida
 * em 30/05 com autorização em 02/06).
 */
import { ValidationError } from '../../../shared/kernel/error.js';
import { err, ok } from '../../../shared/kernel/result.js';
import type { Result } from '../../../shared/kernel/result.js';

export const TIPOS_IMPORTACAO = ['sped', 'sefaz_atual', 'sefaz_proximo'] as const;
export type TipoImportacao = (typeof TIPOS_IMPORTACAO)[number];

const TIPOS_SET = new Set<string>(TIPOS_IMPORTACAO);

export const TipoImportacao = {
  parse(input: unknown): Result<TipoImportacao, ValidationError> {
    if (typeof input !== 'string' || !TIPOS_SET.has(input)) {
      return err(
        new ValidationError(`Tipo de importação inválido`, {
          details: { recebido: input, validos: TIPOS_IMPORTACAO },
        }),
      );
    }
    return ok(input as TipoImportacao);
  },
};
