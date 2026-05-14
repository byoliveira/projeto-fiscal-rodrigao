/**
 * Conversão de valores monetários BR para centavos (inteiro).
 *
 * Cobre os formatos que aparecem em SPED, XLSX SEFAZ e XML NF-e:
 *   "1234.56"      → 123456    (formato SPED — ponto decimal)
 *   "1.234,56"     → 123456    (formato BR — milhar . decimal ,)
 *   "1234,56"      → 123456    (formato BR — só decimal)
 *   "1234"         → 123400    (sem decimal)
 *   ""             → 0         (vazio = zero)
 *   " R$ 1.234,56" → 123456    (espaços e símbolos ignorados)
 *
 * Float-free: nunca passa por Number intermediário com casa decimal.
 * Multiplica por 100 via manipulação de string antes de Number.parseInt
 * para evitar drift de IEEE-754 (clássico do `0.1 + 0.2 !== 0.3`).
 */
import { ValidationError } from '../kernel/error.js';
import { err, ok } from '../kernel/result.js';
import type { Result } from '../kernel/result.js';

const VAZIO = /^\s*$/;
const LIXO = /[^\d.,-]/g; // remove R$, espaços, etc

export function parseValorBrToCentavos(input: string): Result<number, ValidationError> {
  const limpo = input.replace(LIXO, '');
  if (VAZIO.test(limpo)) return ok(0);

  // Determina qual é o separador decimal:
  //   • Se há vírgula, ela é o decimal (formato BR).
  //   • Se há só ponto, é o decimal (formato SPED/anglo).
  let inteiraStr: string;
  let decimalStr: string;

  const ultimaVirgula = limpo.lastIndexOf(',');
  const ultimoPonto = limpo.lastIndexOf('.');

  if (ultimaVirgula > -1 && ultimaVirgula > ultimoPonto) {
    // BR: ponto é milhar, vírgula é decimal
    inteiraStr = limpo.slice(0, ultimaVirgula).replace(/\./g, '').replace(/-/g, '');
    decimalStr = limpo.slice(ultimaVirgula + 1);
  } else if (ultimoPonto > -1 && ultimoPonto > ultimaVirgula) {
    // Anglo/SPED: vírgula é milhar (raro), ponto é decimal
    inteiraStr = limpo.slice(0, ultimoPonto).replace(/,/g, '').replace(/-/g, '');
    decimalStr = limpo.slice(ultimoPonto + 1);
  } else {
    // Nenhum separador decimal: tudo é parte inteira
    inteiraStr = limpo.replace(/[.,]/g, '').replace(/-/g, '');
    decimalStr = '';
  }

  const negativo = limpo.includes('-');

  if (!/^\d*$/.test(inteiraStr) || !/^\d*$/.test(decimalStr)) {
    return err(new ValidationError(`Valor monetário inválido: "${input}"`, { details: { input } }));
  }

  // Normaliza decimal para exatamente 2 dígitos: pad ou trunca.
  const decimal2 = decimalStr.length === 0 ? '00' : decimalStr.padEnd(2, '0').slice(0, 2);

  // Inteira pode ser '', equivale a 0.
  const centavos = Number.parseInt((inteiraStr || '0') + decimal2, 10);
  if (Number.isNaN(centavos)) {
    return err(new ValidationError(`Valor monetário inválido: "${input}"`, { details: { input } }));
  }

  return ok(negativo ? -centavos : centavos);
}
