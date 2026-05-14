/**
 * Use case ObterImportacao — usado pela view e pelo SSE.
 */
import { err, ok } from '../../../../shared/kernel/result.js';
import type { AsyncResult } from '../../../../shared/kernel/result.js';
import type { UUID } from '../../../../shared/kernel/uuid.js';
import { ImportacaoNaoEncontradaError } from '../../domain/errors.js';
import type { Importacao } from '../../domain/importacao.js';
import type { IImportacaoRepository } from '../ports/importacao-repository.port.js';

export class ObterImportacaoUseCase {
  public constructor(private readonly repo: IImportacaoRepository) {}

  public async execute(id: UUID): AsyncResult<Importacao, ImportacaoNaoEncontradaError> {
    const imp = await this.repo.findById(id);
    if (!imp) {
      return err(
        new ImportacaoNaoEncontradaError(`Importação ${id} não encontrada`, { details: { id } }),
      );
    }
    return ok(imp);
  }
}

export class ListarImportacoesRecentesUseCase {
  public constructor(private readonly repo: IImportacaoRepository) {}

  public async execute(limit: number): AsyncResult<readonly Importacao[], never> {
    const list = await this.repo.listRecent(limit);
    return ok(list);
  }
}
