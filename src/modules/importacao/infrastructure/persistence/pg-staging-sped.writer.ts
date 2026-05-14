/**
 * COPY writer para staging_sped_c100.
 *
 * Por que COPY em vez de INSERT em batch:
 *   • COPY FROM STDIN é ~50x mais rápido que INSERT para 5k+ linhas.
 *   • Não passa pelo planner: stream de bytes direto na heap.
 *   • Sem hot lock em B-tree (UNLOGGED + sem FK trigger pesado).
 *
 * Cada chamada writeBatch abre uma connection dedicada, transfere
 * o lote e libera. NÃO participa de unitOfWork (COPY exige connection
 * exclusiva durante o stream). Cleanup é DELETE simples (UNLOGGED
 * é rápido em DELETE).
 */
import type { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { from as copyFrom } from 'pg-copy-streams';

import { getPool } from '../../../../shared/database/index.js';
import type { UUID } from '../../../../shared/kernel/uuid.js';
import type { IStagingSpedWriter } from '../../application/ports/staging-writer.port.js';
import type { SpedC100Record } from '../../domain/sped-c100.js';

import { formatCopyRow } from './_copy-row.js';

const COPY_SQL = `
  COPY staging_sped_c100
    (import_id, line_number, chave, ind_oper, ind_emit, cod_sit,
     serie, numero, dt_doc, dt_es, valor_centavos)
  FROM STDIN
`;

const CLEANUP_SQL = `DELETE FROM staging_sped_c100 WHERE import_id = $1`;

export class PgStagingSpedWriter implements IStagingSpedWriter {
  public async writeBatch(importId: UUID, records: readonly SpedC100Record[]): Promise<void> {
    if (records.length === 0) return;

    const client = await getPool().connect();
    try {
      const copyStream: Writable = client.query(copyFrom(COPY_SQL));

      // Source = generator síncrono que emite linhas TSV em ordem.
      // pipeline aceita iterable síncrono — mais eficiente que async aqui.
      const source = function* (): Generator<string> {
        for (const rec of records) {
          yield formatCopyRow([
            importId,
            rec.lineNumber,
            rec.chave,
            rec.indOper,
            rec.indEmit,
            rec.codSit,
            rec.serie,
            rec.numero,
            rec.dtDoc,
            rec.dtES,
            rec.valorCentavos,
          ]);
        }
      };

      await pipeline(source(), copyStream);
    } finally {
      client.release();
    }
  }

  public async cleanup(importId: UUID): Promise<void> {
    await getPool().query(CLEANUP_SQL, [importId]);
  }
}
