import type { UUID } from '../../../../shared/kernel/uuid.js';
import type { Importacao } from '../../domain/importacao.js';

export interface IImportacaoRepository {
  save(imp: Importacao): Promise<void>;
  /** Atualiza in-place — usado nas transições de estado. */
  update(imp: Importacao): Promise<void>;
  /**
   * Atualização granular de contadores durante o processamento.
   * Usa-se UPDATE direto sem reler o aggregate (race-free no DB).
   */
  bumpProgress(
    id: UUID,
    delta: { readonly linhas: number; readonly registros: number; readonly erros: number },
  ): Promise<void>;
  findById(id: UUID): Promise<Importacao | null>;
  listRecent(limit: number): Promise<readonly Importacao[]>;
}
