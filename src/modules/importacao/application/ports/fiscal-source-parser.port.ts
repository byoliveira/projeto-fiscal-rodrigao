/**
 * Port genérico para parsers de fontes fiscais (SPED, XLSX SEFAZ,
 * XMLs NF-e/CT-e).
 *
 * Modelo de execução:
 *   1. Parser consome o input em streaming.
 *   2. A cada `chunkSize` registros válidos, aguarda `onBatch(batch)`.
 *      Back-pressure natural: enquanto `onBatch` está pendente o
 *      parser não consome mais linhas — quem decide a velocidade
 *      é o sink (e.g. COPY para staging, transformação, etc).
 *   3. Erros por linha vão para `onLineError` (não-fatal).
 *   4. Ao final, flush do buffer remanescente.
 *   5. Retorna ParseStats — útil para logging e métricas.
 *
 * Adicionar um novo formato = nova implementação. O contrato
 * permanece estável. (OCP)
 */
import type { Readable } from 'node:stream';

export interface ParseOptions<T> {
  /** Lote máximo entregue a onBatch. Default = 5000. */
  readonly chunkSize?: number;
  /** Sink — recebe lotes de records em ordem. */
  readonly onBatch: (records: readonly T[]) => Promise<void>;
  /** Hook opcional para erros não-fatais por linha. */
  readonly onLineError?: (lineNumber: number, error: Error) => void;
  /** Nome do arquivo de origem — anexado a records que precisem. */
  readonly sourceName?: string;
}

export interface ParseStats {
  readonly linesRead: number;
  readonly recordsEmitted: number;
  readonly errorsSkipped: number;
  readonly durationMs: number;
}

export interface FiscalSourceParser<T> {
  parse(input: Readable, options: ParseOptions<T>): Promise<ParseStats>;
}
