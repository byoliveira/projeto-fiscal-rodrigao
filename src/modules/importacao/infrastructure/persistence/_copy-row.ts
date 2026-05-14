/**
 * Helpers de formato TEXT para Postgres COPY FROM STDIN.
 *
 * Formato:
 *   • Separador de colunas: \t (TAB)
 *   • Fim de linha: \n
 *   • NULL: \N (backslash + N maiúsculo)
 *   • Escape obrigatório dentro de campos:
 *       \  →  \\
 *       \t →  \t (string literal "\\t")
 *       \n →  \n
 *       \r →  \r
 *
 * Referência: https://www.postgresql.org/docs/current/sql-copy.html
 * (seção "File Formats — Text Format").
 */

const ESCAPE_RE = /[\\\t\n\r]/g;
const ESCAPE_MAP: Readonly<Record<string, string>> = {
  '\\': '\\\\',
  '\t': '\\t',
  '\n': '\\n',
  '\r': '\\r',
};

function escapeField(value: unknown): string {
  if (value === null || value === undefined) return '\\N';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '\\N';
  if (typeof value === 'boolean') return value ? 't' : 'f';
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== 'string') {
    // Não permitimos objects/arrays em colunas COPY — captura bug cedo.
    throw new TypeError(`COPY: tipo "${typeof value}" não suportado em campo`);
  }
  const s = value;
  // Fast-path: maioria das células fiscais não tem caracteres especiais.
  if (s.length === 0) return '';
  return ESCAPE_RE.test(s) ? s.replace(ESCAPE_RE, (c) => ESCAPE_MAP[c] ?? c) : s;
}

/** Codifica uma única linha em TSV com escape Postgres-compatible. */
export function formatCopyRow(values: readonly unknown[]): string {
  const parts: string[] = new Array<string>(values.length);
  for (let i = 0; i < values.length; i++) parts[i] = escapeField(values[i]);
  return parts.join('\t') + '\n';
}
