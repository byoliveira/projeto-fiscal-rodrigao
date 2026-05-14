/**
 * Caso de uso: criar uma nova ConfiguracaoAuditoria.
 *
 * Recebe input já tipado (Zod aprovou no boundary HTTP). Aqui
 * fazemos a validação de DOMÍNIO: VOs decidem se cada peça é
 * válida e o agregado se combina coerentemente.
 *
 * Retorna Result — sem throw para falha de validação de negócio.
 */
import type { ValidationError } from '../../../../shared/kernel/error.js';
import { err, ok } from '../../../../shared/kernel/result.js';
import type { AsyncResult, Result } from '../../../../shared/kernel/result.js';
import { ConfiguracaoAuditoria } from '../../domain/configuracao-auditoria.js';
import { BeneficioFiscal } from '../../domain/value-objects/beneficio-fiscal.js';
import { Competencia } from '../../domain/value-objects/competencia.js';
import { RamoEmpresa } from '../../domain/value-objects/ramo-empresa.js';
import { ToleranciaCentavos } from '../../domain/value-objects/tolerancia-centavos.js';
import { UF } from '../../domain/value-objects/uf.js';
import type { ConfiguracaoOutputDTO, CriarConfiguracaoInputDTO } from '../dtos/configuracao-dto.js';
import type { IConfiguracaoRepository } from '../ports/configuracao-repository.port.js';

import { toOutputDTO } from './_mapping.js';

function firstErr<T>(r: Result<T, ValidationError>): ValidationError | null {
  return r.kind === 'err' ? r.error : null;
}

export class CriarConfiguracaoUseCase {
  public constructor(private readonly repo: IConfiguracaoRepository) {}

  public async execute(
    input: CriarConfiguracaoInputDTO,
  ): AsyncResult<ConfiguracaoOutputDTO, ValidationError> {
    const competencia = Competencia.parse({ mes: input.mes, ano: input.ano });
    const uf = UF.parse(input.uf);
    const ramo = RamoEmpresa.parse(input.ramo);
    const beneficio = BeneficioFiscal.parse(input.beneficioFiscal);
    const tolerancia = ToleranciaCentavos.parse(input.toleranciaCentavos);

    // Reporta o primeiro erro encontrado (UI mostra um por vez no form).
    const firstError =
      firstErr(competencia) ??
      firstErr(uf) ??
      firstErr(ramo) ??
      firstErr(beneficio) ??
      firstErr(tolerancia);
    if (firstError) return err(firstError);

    // Safe: todos `ok` foram afirmados acima.
    if (
      competencia.kind !== 'ok' ||
      uf.kind !== 'ok' ||
      ramo.kind !== 'ok' ||
      beneficio.kind !== 'ok' ||
      tolerancia.kind !== 'ok'
    ) {
      // Inalcançável: firstError ?? null garantiu que não há err acima.
      throw new Error('invariante: todos os parses deveriam ser ok');
    }

    const config = ConfiguracaoAuditoria.criar({
      competencia: competencia.value,
      uf: uf.value,
      ramo: ramo.value,
      beneficio: beneficio.value,
      toleranciaCentavos: tolerancia.value,
      validarUf: input.validarUf,
      alerta2000: input.alerta2000,
    });

    await this.repo.save(config);
    return ok(toOutputDTO(config));
  }
}
