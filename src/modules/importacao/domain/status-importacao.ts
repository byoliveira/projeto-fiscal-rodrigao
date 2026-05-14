/**
 * StatusImportacao — discriminated union representando a máquina
 * de estados do upload + parsing:
 *
 *   Pendente  →  Lendo  ─┬→  Concluida (sucesso, lê todos os bytes)
 *                        └→  Falhou    (erro no upload, parser ou writer)
 *
 * Sem retorno: uma Importacao Concluida/Falhou é terminal. Re-import
 * é uma NOVA Importacao com outro id e nova linhagem de staging.
 *
 * Por que DU em vez de status string:
 *   • Cada estado carrega dados específicos (errorMessage só em Falhou,
 *     finishedAt só em Concluida/Falhou). DU impede acesso indevido.
 *   • Switch exaustivo no compilador acusa estados não tratados.
 */
import { ValidationError } from '../../../shared/kernel/error.js';
import { err, ok } from '../../../shared/kernel/result.js';
import type { Result } from '../../../shared/kernel/result.js';

export type StatusImportacao =
  | { readonly kind: 'pendente'; readonly criadoEm: Date }
  | { readonly kind: 'lendo'; readonly iniciadoEm: Date }
  | {
      readonly kind: 'concluida';
      readonly iniciadoEm: Date;
      readonly finalizadoEm: Date;
      readonly linhasLidas: number;
      readonly registrosEmitidos: number;
      readonly errosIgnorados: number;
    }
  | {
      readonly kind: 'falhou';
      readonly iniciadoEm: Date | null;
      readonly finalizadoEm: Date;
      readonly mensagemErro: string;
    };

export const STATUS_LITERAIS = ['pendente', 'lendo', 'concluida', 'falhou'] as const;
export type StatusLiteral = (typeof STATUS_LITERAIS)[number];

const STATUS_SET = new Set<string>(STATUS_LITERAIS);

export const StatusImportacao = {
  parseLiteral(input: unknown): Result<StatusLiteral, ValidationError> {
    if (typeof input !== 'string' || !STATUS_SET.has(input)) {
      return err(
        new ValidationError('Status de importação inválido', {
          details: { recebido: input, validos: STATUS_LITERAIS },
        }),
      );
    }
    return ok(input as StatusLiteral);
  },

  isTerminal(status: StatusImportacao): boolean {
    return status.kind === 'concluida' || status.kind === 'falhou';
  },
};
