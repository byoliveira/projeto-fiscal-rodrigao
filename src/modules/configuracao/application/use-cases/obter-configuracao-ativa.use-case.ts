/**
 * Caso de uso: obter a configuração ativa (mais recentemente criada).
 *
 * Retorna Result<output | null, never>: null é resposta legítima
 * (primeira execução sem configuração) — distinto de erro.
 */
import { ok } from '../../../../shared/kernel/result.js';
import type { AsyncResult } from '../../../../shared/kernel/result.js';
import type { ConfiguracaoOutputDTO } from '../dtos/configuracao-dto.js';
import type { IConfiguracaoRepository } from '../ports/configuracao-repository.port.js';

import { toOutputDTO } from './_mapping.js';

export class ObterConfiguracaoAtivaUseCase {
  public constructor(private readonly repo: IConfiguracaoRepository) {}

  public async execute(): AsyncResult<ConfiguracaoOutputDTO | null, never> {
    const config = await this.repo.findAtiva();
    return ok(config ? toOutputDTO(config) : null);
  }
}
