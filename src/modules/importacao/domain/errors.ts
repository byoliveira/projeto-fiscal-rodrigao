import { BaseError } from '../../../shared/kernel/error.js';

export class ImportacaoTransicaoInvalidaError extends BaseError {
  public readonly code = 'IMPORTACAO_TRANSICAO_INVALIDA';
  public readonly httpStatus = 409;
}

export class ImportacaoNaoEncontradaError extends BaseError {
  public readonly code = 'IMPORTACAO_NAO_ENCONTRADA';
  public readonly httpStatus = 404;
}

export class UploadInvalidoError extends BaseError {
  public readonly code = 'UPLOAD_INVALIDO';
  public readonly httpStatus = 400;
}
