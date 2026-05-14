/**
 * UF — Unidade Federativa, identificada pelo código IBGE (2 dígitos).
 *
 * O domínio mantém o código IBGE como identidade canônica e expõe
 * a sigla apenas como projeção (formato de exibição). Persistir
 * sigla seria frágil (mudanças raras mas possíveis) e quebraria a
 * compatibilidade com a chave de acesso NF-e (que carrega o código).
 */
import type { Brand } from '../../../../shared/kernel/branded.js';
import { ValidationError } from '../../../../shared/kernel/error.js';
import { err, ok } from '../../../../shared/kernel/result.js';
import type { Result } from '../../../../shared/kernel/result.js';

export type UF = Brand<string, 'UF'>;

// Mapa IBGE -> sigla. Origem: tabela IBGE estados (27 UFs).
const UF_SIGLAS: Readonly<Record<string, string>> = {
  '11': 'RO',
  '12': 'AC',
  '13': 'AM',
  '14': 'RR',
  '15': 'PA',
  '16': 'AP',
  '17': 'TO',
  '21': 'MA',
  '22': 'PI',
  '23': 'CE',
  '24': 'RN',
  '25': 'PB',
  '26': 'PE',
  '27': 'AL',
  '28': 'SE',
  '29': 'BA',
  '31': 'MG',
  '32': 'ES',
  '33': 'RJ',
  '35': 'SP',
  '41': 'PR',
  '42': 'SC',
  '43': 'RS',
  '50': 'MS',
  '51': 'MT',
  '52': 'GO',
  '53': 'DF',
};

const CODIGOS_VALIDOS: ReadonlySet<string> = new Set(Object.keys(UF_SIGLAS));

export const UF = {
  /** Cria UF a partir do código IBGE. */
  parse(codigo: string): Result<UF, ValidationError> {
    if (!CODIGOS_VALIDOS.has(codigo)) {
      return err(
        new ValidationError(`Código IBGE inválido: "${codigo}"`, {
          details: { codigo, validos: [...CODIGOS_VALIDOS].sort((a, b) => a.localeCompare(b)) },
        }),
      );
    }
    return ok(codigo as UF);
  },

  /** Retorna a sigla (ex: '32' -> 'ES'). */
  sigla(uf: UF): string {
    const sigla = UF_SIGLAS[uf];
    if (sigla === undefined) {
      // Inalcançável: parse() garante chave válida no mapa. Lança
      // como InfraError sinalizando bug, não erro de domínio.
      throw new Error(`UF "${uf}" sem sigla — invariante violada`);
    }
    return sigla;
  },

  /** Lista todas as UFs em ordem alfabética por sigla — útil para selects. */
  listar(): readonly { readonly codigo: UF; readonly sigla: string }[] {
    return Object.entries(UF_SIGLAS)
      .map(([codigo, sigla]) => ({ codigo: codigo as UF, sigla }))
      .sort((a, b) => a.sigla.localeCompare(b.sigla));
  },
};
