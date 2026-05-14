/**
 * Smoke test dos parsers — gera fixtures, roda parsers, valida stats.
 *
 * Útil em CI antes dos testes unitários: confirma que o pipeline
 * (parser → batch → consumo) funciona com volume realista e mede
 * tempo + memória aproximados.
 */
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { SefazNotaRecord } from '../src/modules/importacao/domain/sefaz-nota.js';
import type { SpedC100Record } from '../src/modules/importacao/domain/sped-c100.js';
import { SefazXlsxParser } from '../src/modules/importacao/infrastructure/parsers/sefaz-xlsx.parser.js';
import { SpedC100Parser } from '../src/modules/importacao/infrastructure/parsers/sped-c100.parser.js';
import { ChaveAcesso } from '../src/shared/fiscal/chave-acesso.js';
import {
  type FixtureOptions,
  buildSefazXlsx,
  buildSpedFile,
} from '../tests/fixtures/synthetic/build-fixtures.js';

interface Rng {
  nextU32: () => number;
  nextInt: (min: number, maxExclusive: number) => number;
}

function rng(seed: number): Rng {
  let a = seed | 0;
  let b = (seed * 0x9e3779b1) | 0;
  let c = (seed * 0x85ebca6b) | 0;
  let d = (seed * 0xc2b2ae35) | 0;
  const nextU32 = (): number => {
    const t = (b << 9) | 0;
    let r = (a * 5) | 0;
    r = (((r << 7) | (r >>> 25)) * 9) | 0;
    c ^= a;
    d ^= b;
    b ^= c;
    a ^= d;
    c ^= t;
    d = (d << 11) | (d >>> 21);
    return r >>> 0;
  };
  return {
    nextU32,
    nextInt(min, max) {
      return min + (nextU32() % (max - min));
    },
  };
}

interface FixtureSet {
  readonly chaves: readonly string[];
  readonly situacoes: readonly ('00' | '02')[];
  readonly valoresCentavos: readonly number[];
}

function buildSet(opts: FixtureOptions): FixtureSet {
  const r = rng(opts.seed ?? 0xc0ffee);
  const chaves: string[] = [];
  const situacoes: ('00' | '02')[] = [];
  const valores: number[] = [];
  const aa = String(opts.competenciaAno % 100).padStart(2, '0');
  const mm = String(opts.competenciaMes).padStart(2, '0');

  for (let i = 0; i < opts.count; i++) {
    const numero = String(i + 1).padStart(9, '0');
    const codigo = String(r.nextInt(0, 99_999_999)).padStart(8, '0');
    const sem43 = opts.uf + aa + mm + '12345678000190' + '55' + '001' + numero + '1' + codigo;
    let dv = 0;
    for (let k = 0; k < sem43.length; k++) dv = (dv + sem43.charCodeAt(k)) % 10;
    chaves.push(sem43 + String(dv));
    situacoes.push(r.nextU32() < 0.05 * 0xffff_ffff ? '02' : '00');
    valores.push(r.nextInt(1_000, 5_000_000));
  }

  return { chaves, situacoes, valoresCentavos: valores };
}

function fmtMB(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

async function smokeSped(spedPath: string, expectedCount: number): Promise<void> {
  const parser = new SpedC100Parser();
  const collected: SpedC100Record[] = [];
  let batches = 0;

  const memBefore = process.memoryUsage().heapUsed;
  const stats = await parser.parse(createReadStream(spedPath, { encoding: 'utf8' }), {
    chunkSize: 1_000,
    onBatch: async (batch) => {
      collected.push(...batch);
      batches++;
      await Promise.resolve();
    },
  });
  const memAfter = process.memoryUsage().heapUsed;

  console.warn('\n[SPED] resultados:');
  console.warn(`  arquivo:           ${spedPath}`);
  console.warn(`  linesRead:         ${String(stats.linesRead)}`);
  console.warn(
    `  recordsEmitted:    ${String(stats.recordsEmitted)} (esperado ${String(expectedCount)})`,
  );
  console.warn(`  errorsSkipped:     ${String(stats.errorsSkipped)}`);
  console.warn(`  duração:           ${String(stats.durationMs)}ms`);
  console.warn(`  batches:           ${String(batches)}`);
  console.warn(`  memória delta:     ${fmtMB(memAfter - memBefore)}`);

  if (stats.recordsEmitted !== expectedCount) {
    throw new Error(
      `SPED: emitiu ${String(stats.recordsEmitted)}, esperado ${String(expectedCount)}`,
    );
  }
  if (stats.errorsSkipped !== 0) {
    throw new Error(`SPED: ${String(stats.errorsSkipped)} linhas com erro`);
  }
  // Valida que toda chave passa pelo parser estrito (extrai info)
  for (const rec of collected.slice(0, 5)) {
    const info = ChaveAcesso.parse(rec.chave);
    if (info.kind === 'err') throw new Error(`Chave inválida: ${info.error.message}`);
  }
}

async function smokeSefaz(xlsxPath: string, expectedCount: number): Promise<void> {
  const parser = new SefazXlsxParser();
  const collected: SefazNotaRecord[] = [];

  const memBefore = process.memoryUsage().heapUsed;
  const stats = await parser.parse(createReadStream(xlsxPath), {
    chunkSize: 1_000,
    sourceName: 'sefaz-synthetic.xlsx',
    onBatch: async (batch) => {
      collected.push(...batch);
      await Promise.resolve();
    },
  });
  const memAfter = process.memoryUsage().heapUsed;

  console.warn('\n[XLSX] resultados:');
  console.warn(`  arquivo:           ${xlsxPath}`);
  console.warn(`  rowsRead:          ${String(stats.linesRead)}`);
  console.warn(
    `  recordsEmitted:    ${String(stats.recordsEmitted)} (esperado ${String(expectedCount)})`,
  );
  console.warn(`  errorsSkipped:     ${String(stats.errorsSkipped)}`);
  console.warn(`  duração:           ${String(stats.durationMs)}ms`);
  console.warn(`  memória delta:     ${fmtMB(memAfter - memBefore)}`);

  if (stats.recordsEmitted !== expectedCount) {
    throw new Error(
      `XLSX: emitiu ${String(stats.recordsEmitted)}, esperado ${String(expectedCount)}`,
    );
  }
  // Sample de validação
  const first = collected[0];
  if (!first) throw new Error('XLSX: nenhum record');
  console.warn(`  primeira chave:    ${first.chave}`);
  console.warn(`  primeiro valor:    ${String(first.valorCentavos)} centavos`);
  console.warn(`  primeira situação: ${first.situacao}`);
}

async function main(): Promise<void> {
  const count = Number.parseInt(process.argv[2] ?? '5000', 10);
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const outDir = resolve(__dirname, '..', 'tests', 'fixtures', 'synthetic', 'out');
  mkdirSync(outDir, { recursive: true });

  const opts: FixtureOptions = {
    count,
    uf: '32',
    competenciaMes: 5,
    competenciaAno: 2026,
    seed: 0xfeedface,
    canceladaRatio: 0.05,
  };

  console.warn(`Gerando fixtures (${String(count)} registros)…`);
  const t0 = performance.now();
  const set = buildSet(opts);
  const spedPath = join(outDir, 'sped.txt');
  const xlsxPath = join(outDir, 'sefaz.xlsx');
  writeFileSync(spedPath, buildSpedFile(set, opts), 'utf8');
  await buildSefazXlsx(set, xlsxPath, opts);
  console.warn(`  fixtures geradas em ${String(Math.round(performance.now() - t0))}ms`);

  await smokeSped(spedPath, count);
  await smokeSefaz(xlsxPath, count);

  console.warn('\nSmoke test OK ✓');
}

main().catch((err: unknown) => {
  console.error('[smoke-parsers] FALHA:', err);
  process.exit(1);
});
