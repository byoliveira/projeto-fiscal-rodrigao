/**
 * Ports para sinks de staging.
 *
 * Cada writer recebe lotes do parser e os persiste no staging
 * correspondente via COPY FROM STDIN. Cleanup é responsabilidade
 * do caller (use case) em caso de falha.
 */
import type { UUID } from '../../../../shared/kernel/uuid.js';
import type { SefazNotaRecord } from '../../domain/sefaz-nota.js';
import type { SpedC100Record } from '../../domain/sped-c100.js';

export interface IStagingSpedWriter {
  writeBatch(importId: UUID, records: readonly SpedC100Record[]): Promise<void>;
  cleanup(importId: UUID): Promise<void>;
}

export interface IStagingSefazWriter {
  writeBatch(importId: UUID, records: readonly SefazNotaRecord[]): Promise<void>;
  cleanup(importId: UUID): Promise<void>;
}
