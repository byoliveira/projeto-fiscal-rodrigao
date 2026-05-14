/**
 * Record extraído da planilha SEFAZ (xlsx).
 *
 * Mapeamento de colunas é FUZZY — a planilha não tem schema fixo:
 * a primeira linha é o header e o parser tenta identificar cada
 * coluna pelo nome normalizado contra uma tabela de sinônimos.
 *
 * Datas vêm como Date do exceljs (cellDates), serializadas para
 * string ISO no record para passar por COPY/INSERT sem perda.
 */
import type { ChaveAcesso } from '../../../shared/fiscal/chave-acesso.js';

export interface SefazNotaRecord {
  readonly rowNumber: number;
  readonly chave: ChaveAcesso;
  readonly chaveRaw: string;
  readonly situacao: string;
  readonly dtEmissao: string | null; // ISO yyyy-mm-dd
  readonly dtAutorizacao: string | null;
  readonly numero: string;
  readonly serie: string;
  readonly valorCentavos: number;
  readonly arquivo: string;
}
