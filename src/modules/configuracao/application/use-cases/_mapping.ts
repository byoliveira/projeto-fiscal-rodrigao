/**
 * Mapeamento aggregate → OutputDTO.
 *
 * Mantido como módulo separado (`_` prefix marca uso interno do
 * application layer). Use cases que retornam config compartilham
 * a mesma serialização — DRY sem precisar criar uma classe.
 */
import type { ConfiguracaoAuditoria } from '../../domain/configuracao-auditoria.js';
import { BeneficioFiscal } from '../../domain/value-objects/beneficio-fiscal.js';
import { Competencia } from '../../domain/value-objects/competencia.js';
import { UF } from '../../domain/value-objects/uf.js';
import type { ConfiguracaoOutputDTO } from '../dtos/configuracao-dto.js';

export function toOutputDTO(c: ConfiguracaoAuditoria): ConfiguracaoOutputDTO {
  return {
    id: c.id,
    mes: c.competencia.mes,
    ano: c.competencia.ano,
    competencia: Competencia.format(c.competencia),
    uf: c.uf,
    siglaUf: UF.sigla(c.uf),
    ramo: c.ramo,
    beneficioFiscal: BeneficioFiscal.toDbValue(c.beneficio),
    beneficioLabel: BeneficioFiscal.label(c.beneficio),
    toleranciaCentavos: c.toleranciaCentavos,
    validarUf: c.validarUf,
    alerta2000: c.alerta2000,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}
