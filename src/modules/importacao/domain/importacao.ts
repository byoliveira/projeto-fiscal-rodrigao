/**
 * Aggregate Importacao — representa um upload de SPED ou planilha SEFAZ
 * sendo processado.
 *
 * Imutável: cada transição retorna um novo aggregate. Isso garante que
 * leituras concorrentes nunca vejam estado parcial.
 *
 * O aggregate NÃO conhece staging tables nem persistência — é só dados +
 * regras de transição. A composição com COPY/repo acontece no use case.
 */
import { uuidV7 } from '../../../shared/kernel/uuid.js';
import type { UUID } from '../../../shared/kernel/uuid.js';

import { ImportacaoTransicaoInvalidaError } from './errors.js';
import type { StatusImportacao } from './status-importacao.js';
import type { TipoImportacao } from './tipo-importacao.js';

export interface Importacao {
  readonly id: UUID;
  readonly tipo: TipoImportacao;
  readonly arquivoNome: string;
  readonly sha256: string | null; // null enquanto Pendente; preenchido ao final do stream
  readonly tamanhoBytes: number | null;
  readonly status: StatusImportacao;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface NovaImportacaoInput {
  readonly tipo: TipoImportacao;
  readonly arquivoNome: string;
}

export const Importacao = {
  criar(input: NovaImportacaoInput): Importacao {
    const now = new Date();
    return {
      id: uuidV7(),
      tipo: input.tipo,
      arquivoNome: input.arquivoNome,
      sha256: null,
      tamanhoBytes: null,
      status: { kind: 'pendente', criadoEm: now },
      createdAt: now,
      updatedAt: now,
    };
  },

  /** Transição Pendente → Lendo. */
  iniciar(imp: Importacao, iniciadoEm: Date): Importacao {
    if (imp.status.kind !== 'pendente') {
      throw new ImportacaoTransicaoInvalidaError(
        `Importação ${imp.id}: não é possível iniciar a partir de "${imp.status.kind}"`,
        { details: { id: imp.id, statusAtual: imp.status.kind } },
      );
    }
    return {
      ...imp,
      status: { kind: 'lendo', iniciadoEm },
      updatedAt: new Date(),
    };
  },

  /** Transição Lendo → Concluida. */
  concluir(
    imp: Importacao,
    stats: {
      readonly sha256: string;
      readonly tamanhoBytes: number;
      readonly linhasLidas: number;
      readonly registrosEmitidos: number;
      readonly errosIgnorados: number;
      readonly finalizadoEm: Date;
    },
  ): Importacao {
    if (imp.status.kind !== 'lendo') {
      throw new ImportacaoTransicaoInvalidaError(
        `Importação ${imp.id}: não é possível concluir a partir de "${imp.status.kind}"`,
        { details: { id: imp.id, statusAtual: imp.status.kind } },
      );
    }
    return {
      ...imp,
      sha256: stats.sha256,
      tamanhoBytes: stats.tamanhoBytes,
      status: {
        kind: 'concluida',
        iniciadoEm: imp.status.iniciadoEm,
        finalizadoEm: stats.finalizadoEm,
        linhasLidas: stats.linhasLidas,
        registrosEmitidos: stats.registrosEmitidos,
        errosIgnorados: stats.errosIgnorados,
      },
      updatedAt: new Date(),
    };
  },

  /** Transição Pendente|Lendo → Falhou. */
  falhar(imp: Importacao, mensagemErro: string, finalizadoEm: Date): Importacao {
    if (imp.status.kind === 'concluida' || imp.status.kind === 'falhou') {
      throw new ImportacaoTransicaoInvalidaError(
        `Importação ${imp.id}: já está em estado terminal "${imp.status.kind}"`,
        { details: { id: imp.id, statusAtual: imp.status.kind } },
      );
    }
    const iniciadoEm = imp.status.kind === 'lendo' ? imp.status.iniciadoEm : null;
    return {
      ...imp,
      status: {
        kind: 'falhou',
        iniciadoEm,
        finalizadoEm,
        mensagemErro,
      },
      updatedAt: new Date(),
    };
  },

  hydrate(data: Importacao): Importacao {
    return data;
  },
};
