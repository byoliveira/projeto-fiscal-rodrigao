import { BaseError } from '../../../shared/kernel/error.js';

/** Configuração não localizada ao executar busca de configuração ativa. */
export class ConfiguracaoNaoEncontradaError extends BaseError {
  public readonly code = 'CONFIGURACAO_NAO_ENCONTRADA';
  public readonly httpStatus = 404;
}
