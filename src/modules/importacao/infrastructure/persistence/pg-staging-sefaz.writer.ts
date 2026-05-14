/**
 * COPY writer para staging_sefaz_nfe (análogo ao SPED writer).
 */
import type { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { from as copyFrom } from 'pg-copy-streams';

import { getPool } from '../../../../shared/database/index.js';
import type { UUID } from '../../../../shared/kernel/uuid.js';
import type { IStagingSefazWriter } from '../../application/ports/staging-writer.port.js';
import type { SefazNotaRecord } from '../../domain/sefaz-nota.js';

import { formatCopyRow } from './_copy-row.js';

const COPY_SQL = `
  COPY staging_sefaz_nfe
    (import_id, row_number, chave, chave_raw, situacao,
     dt_emissao, dt_autorizacao, numero, serie, valor_centavos, arquivo)
  FROM STDIN
`;

const CLEANUP_SQL = `DELETE FROM staging_sefaz_nfe WHERE import_id = $1`;

export class PgStagingSefazWriter implements IStagingSefazWriter {
  public async writeBatch(importId: UUID, records: readonly SefazNotaRecord[]): Promise<void> {
    if (records.length === 0) return;

    const client = await getPool().connect();
    try {
      const copyStream: Writable = client.query(copyFrom(COPY_SQL));
      const source = function* (): Generator<string> {
        for (const rec of records) {
          yield formatCopyRow([
            importId,
            rec.rowNumber,
            rec.chave,
            rec.chaveRaw,
            rec.situacao,
            rec.dtEmissao,
            rec.dtAutorizacao,
            rec.numero,
            rec.serie,
            rec.valorCentavos,
            rec.arquivo,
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
