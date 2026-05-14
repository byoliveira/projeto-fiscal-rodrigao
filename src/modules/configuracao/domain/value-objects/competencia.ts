/**
 * Competencia — período fiscal mensal (mês + ano).
 *
 * Modelado como VO imutável: dois pequenos inteiros validados juntos
 * (mês 1..12, ano 2000..2100). Igualdade estrutural via mesma chave.
 *
 * Note que NÃO usamos `Date` aqui: competência é "mês de calendário",
 * não um instante. Operações como "competência seguinte" são
 * aritméticas, não temporais.
 */
import { ValidationError } from '../../../../shared/kernel/error.js';
import { err, ok } from '../../../../shared/kernel/result.js';
import type { Result } from '../../../../shared/kernel/result.js';

export interface Competencia {
  readonly mes: number; // 1..12
  readonly ano: number; // 2000..2100
}

const ANO_MIN = 2000;
const ANO_MAX = 2100;

function isInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n);
}

export const Competencia = {
  parse(input: {
    readonly mes: unknown;
    readonly ano: unknown;
  }): Result<Competencia, ValidationError> {
    const { mes, ano } = input;
    if (!isInt(mes) || mes < 1 || mes > 12) {
      return err(new ValidationError('Mês deve ser inteiro entre 1 e 12', { details: { mes } }));
    }
    if (!isInt(ano) || ano < ANO_MIN || ano > ANO_MAX) {
      return err(
        new ValidationError(`Ano deve ser inteiro entre ${String(ANO_MIN)} e ${String(ANO_MAX)}`, {
          details: { ano },
        }),
      );
    }
    return ok({ mes, ano });
  },

  equals(a: Competencia, b: Competencia): boolean {
    return a.mes === b.mes && a.ano === b.ano;
  },

  /** Retorna competência seguinte (rolar dezembro -> janeiro do próximo ano). */
  proxima(c: Competencia): Competencia {
    return c.mes === 12 ? { mes: 1, ano: c.ano + 1 } : { mes: c.mes + 1, ano: c.ano };
  },

  /** Compara duas competências: <0, 0, >0 (estilo Comparator). */
  compare(a: Competencia, b: Competencia): number {
    return a.ano !== b.ano ? a.ano - b.ano : a.mes - b.mes;
  },

  /** Formata como "MM/YYYY". */
  format(c: Competencia): string {
    return `${String(c.mes).padStart(2, '0')}/${String(c.ano)}`;
  },
};
