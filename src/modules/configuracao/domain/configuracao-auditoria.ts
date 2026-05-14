/**
 * Aggregate ConfiguracaoAuditoria.
 *
 * Identidade: UUID v7. Toda criação passa por `criar()` que retorna
 * Result — não é possível instanciar fora dele (factory pattern com
 * objeto literal em vez de `class new`).
 *
 * Reconstituição a partir do banco usa `hydrate()` — confia nos
 * dados (já passaram pela escrita) mas reaplica tipos branded.
 */
import { uuidV7 } from '../../../shared/kernel/uuid.js';
import type { UUID } from '../../../shared/kernel/uuid.js';

import type { BeneficioFiscal } from './value-objects/beneficio-fiscal.js';
import type { Competencia } from './value-objects/competencia.js';
import type { RamoEmpresa } from './value-objects/ramo-empresa.js';
import type { ToleranciaCentavos } from './value-objects/tolerancia-centavos.js';
import type { UF } from './value-objects/uf.js';

export interface ConfiguracaoAuditoria {
  readonly id: UUID;
  readonly competencia: Competencia;
  readonly uf: UF;
  readonly ramo: RamoEmpresa;
  readonly beneficio: BeneficioFiscal;
  readonly toleranciaCentavos: ToleranciaCentavos;
  readonly validarUf: boolean;
  readonly alerta2000: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CriarConfiguracaoInput {
  readonly competencia: Competencia;
  readonly uf: UF;
  readonly ramo: RamoEmpresa;
  readonly beneficio: BeneficioFiscal;
  readonly toleranciaCentavos: ToleranciaCentavos;
  readonly validarUf: boolean;
  readonly alerta2000: boolean;
}

export const ConfiguracaoAuditoria = {
  criar(input: CriarConfiguracaoInput): ConfiguracaoAuditoria {
    const now = new Date();
    return {
      id: uuidV7(),
      competencia: input.competencia,
      uf: input.uf,
      ramo: input.ramo,
      beneficio: input.beneficio,
      toleranciaCentavos: input.toleranciaCentavos,
      validarUf: input.validarUf,
      alerta2000: input.alerta2000,
      createdAt: now,
      updatedAt: now,
    };
  },

  hydrate(data: ConfiguracaoAuditoria): ConfiguracaoAuditoria {
    return data;
  },
};
