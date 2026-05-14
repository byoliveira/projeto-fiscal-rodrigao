/**
 * ChaveAcesso — chave de acesso de NF-e/NFC-e/CT-e (44 dígitos).
 *
 * Layout posicional (RFC SEFAZ):
 *   2  cUF             — código IBGE do estado emissor
 *   4  AAMM            — ano + mês de emissão (2 dígitos cada)
 *  14  CNPJ            — emissor
 *   2  modelo          — '55' NF-e, '57' CT-e, '65' NFC-e
 *   3  série
 *   9  número do doc
 *   1  tpEmissao
 *   8  código numérico (aleatório)
 *   1  DV (módulo 11)
 *
 * Esta VO NÃO valida o DV — alinha-se ao HTML original (`normalizarChave`)
 * que apenas exige 44 dígitos. Validação de DV pode ser adicionada como
 * `parseStrict()` quando o requisito aparecer.
 */
import type { Brand } from '../kernel/branded.js';
import { ValidationError } from '../kernel/error.js';
import { err, ok } from '../kernel/result.js';
import type { Result } from '../kernel/result.js';

export type ChaveAcesso = Brand<string, 'ChaveAcesso'>;

export type ModeloDocumento = '55' | '57' | '65';

export interface ChaveAcessoInfo {
  readonly chave: ChaveAcesso;
  /** Código IBGE da UF emissora (2 dígitos, sem validação contra tabela). */
  readonly uf: string;
  /** Ano de emissão (4 dígitos — assume século 21). */
  readonly ano: number;
  /** Mês de emissão (1..12). */
  readonly mes: number;
  /** Competência formatada "MMYYYY" para join com SPED. */
  readonly competencia: string;
  readonly cnpj: string;
  readonly modelo: ModeloDocumento;
  readonly serie: string;
  readonly numero: string;
  readonly tipoEmissao: string;
  readonly codigoNumerico: string;
  readonly dv: string;
}

const PATTERN_44_DIGITS = /^[0-9]{44}$/;
const MODELOS_VALIDOS: ReadonlySet<string> = new Set(['55', '57', '65']);

export const ChaveAcesso = {
  /**
   * Remove tudo que não é dígito. Útil quando a chave vem com
   * espaços, hífens ou prefixo "NFe"/"CTe" (formato do XML).
   */
  normalize(input: string): string {
    return input.replace(/\D+/g, '');
  },

  /** Valida formato (44 dígitos). Não valida DV. */
  parseRaw(input: string): Result<ChaveAcesso, ValidationError> {
    const normalized = ChaveAcesso.normalize(input);
    if (!PATTERN_44_DIGITS.test(normalized)) {
      return err(
        new ValidationError(
          `Chave de acesso deve ter 44 dígitos (recebeu ${String(normalized.length)})`,
          {
            details: { input },
          },
        ),
      );
    }
    return ok(normalized as ChaveAcesso);
  },

  /**
   * Valida + extrai todos os campos posicionais.
   * Esta é a forma canônica de usar a VO em fluxos de auditoria.
   */
  parse(input: string): Result<ChaveAcessoInfo, ValidationError> {
    const raw = ChaveAcesso.parseRaw(input);
    if (raw.kind === 'err') return raw;
    const chave = raw.value;

    const uf = chave.slice(0, 2);
    const aa = chave.slice(2, 4);
    const mm = chave.slice(4, 6);
    const cnpj = chave.slice(6, 20);
    const modelo = chave.slice(20, 22);
    const serie = chave.slice(22, 25);
    const numero = chave.slice(25, 34);
    const tipoEmissao = chave.slice(34, 35);
    const codigoNumerico = chave.slice(35, 43);
    const dv = chave.slice(43, 44);

    const anoAA = Number.parseInt(aa, 10);
    const mes = Number.parseInt(mm, 10);

    if (mes < 1 || mes > 12) {
      return err(
        new ValidationError(`Mês inválido na chave de acesso: ${String(mes)}`, {
          details: { chave, posMes: mm },
        }),
      );
    }
    if (!MODELOS_VALIDOS.has(modelo)) {
      return err(
        new ValidationError(`Modelo de documento desconhecido: "${modelo}"`, {
          details: { chave, modelo, modelosConhecidos: [...MODELOS_VALIDOS] },
        }),
      );
    }

    // Assume século 21 — chaves anteriores a 2000 não existem (NF-e
    // começou em 2006). Em 2100 reavaliamos.
    const ano = 2000 + anoAA;

    return ok({
      chave,
      uf,
      ano,
      mes,
      competencia: `${mm}${String(ano)}`,
      cnpj,
      modelo: modelo as ModeloDocumento,
      serie,
      numero,
      tipoEmissao,
      codigoNumerico,
      dv,
    });
  },

  /** Formata para exibição em grupos de 4 dígitos. */
  format(chave: ChaveAcesso): string {
    return chave.replace(/(.{4})/g, '$1 ').trimEnd();
  },
};
