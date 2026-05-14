/**
 * Gerador determinístico de fixtures sintéticas SPED + XLSX.
 *
 * Usado como baseline até o usuário enviar fixtures reais para
 * validar paridade comportamental com o HTML original.
 *
 * Determinístico: PRNG semeado, mesmas chaves a cada execução.
 * Isso garante reprodutibilidade dos testes de regressão.
 *
 * Uso: `tsx tests/fixtures/synthetic/build-fixtures.ts [out_dir]`
 */
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import ExcelJS from 'exceljs';

import { ChaveAcesso } from '../../../src/shared/fiscal/chave-acesso.js';

// ─────────────────────────────────────────────────────────────────
// PRNG xoshiro128** — determinístico, rápido, sem dep externa
// ─────────────────────────────────────────────────────────────────

class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  public constructor(seed: number) {
    this.a = seed | 0;
    this.b = (seed * 0x9e3779b1) | 0;
    this.c = (seed * 0x85ebca6b) | 0;
    this.d = (seed * 0xc2b2ae35) | 0;
  }

  /** Inteiro 32-bit não-negativo. */
  public nextU32(): number {
    const t = (this.b << 9) | 0;
    let r = (this.a * 5) | 0;
    r = (((r << 7) | (r >>> 25)) * 9) | 0;
    this.c ^= this.a;
    this.d ^= this.b;
    this.b ^= this.c;
    this.a ^= this.d;
    this.c ^= t;
    this.d = (this.d << 11) | (this.d >>> 21);
    return r >>> 0;
  }

  public nextInt(min: number, maxExclusive: number): number {
    return min + (this.nextU32() % (maxExclusive - min));
  }
}

// ─────────────────────────────────────────────────────────────────
// Geração de chaves de acesso válidas em formato (sem DV correto)
// ─────────────────────────────────────────────────────────────────

function pad(n: number, len: number): string {
  return String(n).padStart(len, '0');
}

interface ChaveSpec {
  readonly uf: string; // 2 dígitos
  readonly ano: number; // 4 dígitos
  readonly mes: number; // 1..12
  readonly cnpj: string; // 14 dígitos
  readonly modelo: '55' | '57' | '65';
  readonly serie: number; // 0..999
  readonly numero: number; // 1..999999999
  readonly tipoEmissao: '1';
  readonly codigoNumerico: string; // 8 dígitos
}

function buildChave(spec: ChaveSpec): string {
  const aa = pad(spec.ano % 100, 2);
  const mm = pad(spec.mes, 2);
  const ser = pad(spec.serie, 3);
  const num = pad(spec.numero, 9);
  const cnum = spec.codigoNumerico.padStart(8, '0').slice(-8);
  const sem43 = spec.uf + aa + mm + spec.cnpj + spec.modelo + ser + num + spec.tipoEmissao + cnum;

  // DV "calculado" — não-real, mas estável e numérico. Para paridade
  // com SEFAZ usar fixtures reais; estes só validam o pipeline.
  let dv = 0;
  for (let i = 0; i < sem43.length; i++) dv = (dv + sem43.charCodeAt(i)) % 10;
  return sem43 + String(dv);
}

export interface FixtureOptions {
  readonly count: number;
  readonly uf: string;
  readonly competenciaMes: number;
  readonly competenciaAno: number;
  readonly seed?: number;
  readonly canceladaRatio?: number; // 0..1
  readonly mesSeguinteRatio?: number; // chaves emitidas no mês auditado mas com situação para próximo mês
}

interface FixtureSet {
  readonly chaves: readonly string[];
  readonly situacoes: readonly ('00' | '02')[]; // SPED cod_sit (paridade com canceladas)
  readonly valoresCentavos: readonly number[];
}

function buildFixtureSet(opts: FixtureOptions): FixtureSet {
  const rng = new Rng(opts.seed ?? 0xc0ffee);
  const chaves: string[] = [];
  const situacoes: ('00' | '02')[] = [];
  const valoresCentavos: number[] = [];
  const canceladaRatio = opts.canceladaRatio ?? 0.05;
  const cnpj = '12345678000190'; // emissor fixo

  for (let i = 0; i < opts.count; i++) {
    chaves.push(
      buildChave({
        uf: opts.uf,
        ano: opts.competenciaAno,
        mes: opts.competenciaMes,
        cnpj,
        modelo: '55',
        serie: 1,
        numero: i + 1,
        tipoEmissao: '1',
        codigoNumerico: pad(rng.nextInt(0, 99_999_999), 8),
      }),
    );
    situacoes.push(rng.nextU32() < canceladaRatio * 0xffff_ffff ? '02' : '00');
    // valor entre R$ 10,00 e R$ 50.000,00
    valoresCentavos.push(rng.nextInt(1_000, 5_000_000));
  }

  return { chaves, situacoes, valoresCentavos };
}

// ─────────────────────────────────────────────────────────────────
// Emit SPED .txt
// ─────────────────────────────────────────────────────────────────

function centavosToBrDecimal(centavos: number): string {
  const sign = centavos < 0 ? '-' : '';
  const abs = Math.abs(centavos);
  const inteira = Math.floor(abs / 100);
  const dec = abs % 100;
  return `${sign}${String(inteira)},${pad(dec, 2)}`;
}

export function buildSpedFile(set: FixtureSet, opts: FixtureOptions): string {
  const lines: string[] = [];
  lines.push('|0000|017|0|01012026|31012026|RAZAO SOCIAL|12345678000190||ES|123456|123456|A||');
  lines.push('|0001|0|');
  lines.push('|C001|0|');

  for (let i = 0; i < set.chaves.length; i++) {
    const chave = set.chaves[i]!;
    const codSit = set.situacoes[i]!;
    const valor = centavosToBrDecimal(set.valoresCentavos[i]!);
    const dtDoc = `${pad(opts.competenciaMes, 2)}012026`; // 01/MM/AAAA simplificado
    // |C100|IND_OPER|IND_EMIT|COD_PART|COD_MOD|COD_SIT|SER|NUM_DOC|CHV_NFE|DT_DOC|DT_E_S|VL_DOC|... (ind_emit=0 emissão própria)
    lines.push(
      `|C100|1|0||55|${codSit}|001|${pad(i + 1, 9)}|${chave}|${dtDoc}|${dtDoc}|${valor}|0|0|${valor}|0,00|9|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|`,
    );
  }
  lines.push('|C990|' + String(set.chaves.length + 1) + '|');
  lines.push('|9999|' + String(lines.length + 1) + '|');
  return lines.join('\n');
}

// ─────────────────────────────────────────────────────────────────
// Emit XLSX SEFAZ
// ─────────────────────────────────────────────────────────────────

export async function buildSefazXlsx(
  set: FixtureSet,
  outPath: string,
  opts: FixtureOptions,
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('SEFAZ');
  ws.columns = [
    { header: 'Chave de Acesso', key: 'chave', width: 50 },
    { header: 'Situação', key: 'situacao', width: 20 },
    { header: 'Data Emissão', key: 'dt_emissao', width: 14 },
    { header: 'Data Autorização', key: 'dt_autorizacao', width: 14 },
    { header: 'Número NF', key: 'num_nf', width: 12 },
    { header: 'Série', key: 'serie', width: 8 },
    { header: 'Valor Total', key: 'valor', width: 14 },
  ];

  // Espelha as canceladas SPED ⇒ "Cancelada" e regulares ⇒ "Autorizada"
  for (let i = 0; i < set.chaves.length; i++) {
    const sitSefaz = set.situacoes[i] === '02' ? 'Cancelada' : 'Autorizada';
    ws.addRow({
      chave: set.chaves[i]!,
      situacao: sitSefaz,
      dt_emissao: `${pad(1, 2)}/${pad(opts.competenciaMes, 2)}/${String(opts.competenciaAno)}`,
      dt_autorizacao: `${pad(1, 2)}/${pad(opts.competenciaMes, 2)}/${String(opts.competenciaAno)}`,
      num_nf: i + 1,
      serie: 1,
      valor: (set.valoresCentavos[i]! / 100).toFixed(2).replace('.', ','),
    });
  }

  await wb.xlsx.writeFile(outPath);
}

// ─────────────────────────────────────────────────────────────────
// Entry — gera ambos arquivos
// ─────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const outDir = resolve(process.argv[2] ?? __dirname, 'out');
  mkdirSync(outDir, { recursive: true });

  const opts: FixtureOptions = {
    count: Number.parseInt(process.argv[3] ?? '1000', 10),
    uf: '32',
    competenciaMes: 5,
    competenciaAno: 2026,
    seed: 0xfeedface,
    canceladaRatio: 0.05,
  };

  const set = buildFixtureSet(opts);

  const { writeFileSync } = await import('node:fs');
  const spedPath = join(outDir, 'sped-synthetic.txt');
  const xlsxPath = join(outDir, 'sefaz-synthetic.xlsx');

  const spedContent = buildSpedFile(set, opts);
  writeFileSync(spedPath, spedContent, 'utf8');
  await buildSefazXlsx(set, xlsxPath, opts);

  // Garante que o ChaveAcesso parser aceita as chaves geradas — sanidade.
  const first = ChaveAcesso.parse(set.chaves[0]!);
  if (first.kind === 'err') throw new Error(`Chave gerada inválida: ${first.error.message}`);

  console.warn(`[fixtures] gerados:`);
  console.warn(
    `  SPED:  ${spedPath} (${String(opts.count)} C100, ${String(spedContent.length)} bytes)`,
  );
  console.warn(`  XLSX:  ${xlsxPath}`);
}

if (import.meta.url === `file://${process.argv[1] ?? ''}`) {
  main().catch((err: unknown) => {
    console.error('[fixtures] falha:', err);
    process.exit(1);
  });
}
