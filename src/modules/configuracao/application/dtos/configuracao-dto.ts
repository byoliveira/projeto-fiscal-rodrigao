/**
 * DTOs do contexto Configuracao.
 *
 * - InputDTO atravessa a fronteira HTTP → application (vem do Zod schema).
 * - OutputDTO atravessa application → HTTP (vai para a view).
 *
 * Mantemos input/output separados do domínio para não vazar formato
 * de armazenamento ou wire-format na lógica de negócio.
 */
import type { TipoBeneficio } from '../../domain/value-objects/beneficio-fiscal.js';
import type { RamoEmpresa } from '../../domain/value-objects/ramo-empresa.js';

export interface CriarConfiguracaoInputDTO {
  readonly mes: number;
  readonly ano: number;
  readonly uf: string;
  readonly ramo: RamoEmpresa;
  readonly beneficioFiscal: TipoBeneficio;
  readonly toleranciaCentavos: number;
  readonly validarUf: boolean;
  readonly alerta2000: boolean;
}

export interface ConfiguracaoOutputDTO {
  readonly id: string;
  readonly mes: number;
  readonly ano: number;
  readonly competencia: string; // "MM/YYYY"
  readonly uf: string;
  readonly siglaUf: string;
  readonly ramo: RamoEmpresa;
  readonly beneficioFiscal: TipoBeneficio;
  readonly beneficioLabel: string;
  readonly toleranciaCentavos: number;
  readonly validarUf: boolean;
  readonly alerta2000: boolean;
  readonly createdAt: string; // ISO
  readonly updatedAt: string;
}
