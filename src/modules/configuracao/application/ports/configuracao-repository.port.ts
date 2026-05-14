/**
 * Port do repositório de Configuracao.
 *
 * Use cases dependem desta interface, NÃO de uma implementação
 * concreta. Em produção é PgConfiguracaoRepository; em testes
 * unitários pode ser um in-memory fake (LSP).
 */
import type { UUID } from '../../../../shared/kernel/uuid.js';
import type { ConfiguracaoAuditoria } from '../../domain/configuracao-auditoria.js';

export interface IConfiguracaoRepository {
  save(config: ConfiguracaoAuditoria): Promise<void>;
  findById(id: UUID): Promise<ConfiguracaoAuditoria | null>;
  /** Retorna a configuração mais recentemente criada, ou null. */
  findAtiva(): Promise<ConfiguracaoAuditoria | null>;
}
