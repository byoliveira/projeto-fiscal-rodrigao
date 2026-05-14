/**
 * Formatadores reutilizáveis em views e exports.
 * Mantidos em TS para que controllers e EJS possam compartilhá-los.
 */

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
});

const PCT = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const DATE_PTBR = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const DATETIME_PTBR = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Formata centavos (BIGINT) como string BRL. */
export function formatBrlFromCentavos(centavos: number | bigint): string {
  const v = typeof centavos === 'bigint' ? Number(centavos) : centavos;
  return BRL.format(v / 100);
}

/** Formata fração (0..1) como percentual pt-BR. */
export function formatPercent(fraction: number): string {
  return PCT.format(fraction);
}

/** Formata data pt-BR (dd/mm/yyyy). */
export function formatDate(date: Date | string | null | undefined): string {
  if (date === null || date === undefined) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  return Number.isNaN(d.getTime()) ? '—' : DATE_PTBR.format(d);
}

/** Formata data+hora pt-BR. */
export function formatDateTime(date: Date | string | null | undefined): string {
  if (date === null || date === undefined) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  return Number.isNaN(d.getTime()) ? '—' : DATETIME_PTBR.format(d);
}

/** Formata uma chave de acesso de 44 dígitos em grupos de 4 para legibilidade. */
export function formatChaveAcesso(chave: string): string {
  if (chave.length !== 44) return chave;
  return chave.replace(/(\d{4})/g, '$1 ').trimEnd();
}
