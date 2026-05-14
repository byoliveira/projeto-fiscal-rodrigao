/**
 * Record SPED C100 normalizado.
 *
 * Campos no layout |C100|... do SPED Fiscal (bloco C):
 *   [2]  IND_OPER       '0' entrada / '1' saída
 *   [3]  IND_EMIT       '0' emissão própria / '1' terceiros
 *   [6]  COD_SIT        situação do doc (00..09)
 *   [7]  SER            série
 *   [8]  NUM_DOC        número
 *   [9]  CHV_NFE        chave de acesso (44 dígitos)
 *   [10] DT_DOC         data emissão (DDMMYYYY)
 *   [11] DT_E_S         data entrada/saída
 *   [12] VL_DOC         valor total do documento
 *
 * Mantemos as datas como STRING raw do SPED — parser de data é
 * responsabilidade do use case (que conhece o fuso e formato).
 */
import type { ChaveAcesso } from '../../../shared/fiscal/chave-acesso.js';

export type IndOper = '0' | '1';
export type IndEmit = '0' | '1';

/** Códigos de situação do documento no SPED (Bloco C). */
export type CodigoSituacaoSped =
  | '00' // Regular
  | '01' // Regular extemporâneo
  | '02' // Cancelado
  | '03' // Cancelado extemporâneo
  | '04' // Denegado
  | '05' // Denegado extemporâneo
  | '06' // Complementar
  | '07' // Complementar extemporâneo
  | '08' // Regime especial
  | '09'; // Simplificado

export interface SpedC100Record {
  readonly lineNumber: number;
  readonly chave: ChaveAcesso;
  readonly indOper: IndOper;
  readonly indEmit: IndEmit;
  readonly codSit: CodigoSituacaoSped;
  readonly serie: string;
  readonly numero: string;
  readonly dtDoc: string; // DDMMYYYY raw do SPED
  readonly dtES: string; // entrada/saída
  readonly valorCentavos: number;
}
