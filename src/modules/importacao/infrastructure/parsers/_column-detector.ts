/**
 * Detecção fuzzy de colunas das planilhas SEFAZ.
 *
 * O HTML original tinha esta lógica acoplada — extraímos como helper
 * para reuso e testabilidade. Normaliza cada header (lowercase, sem
 * diacríticos, sem não-alfanuméricos) e procura substring contra
 * uma lista de sinônimos por campo.
 *
 * Para adicionar suporte a uma nova variante de header, basta
 * incluir o termo na tabela COLUMN_SYNONYMS — sem mudar a lógica.
 */

export type CampoSefaz =
  | 'chave'
  | 'situacao'
  | 'dt_emissao'
  | 'dt_autorizacao'
  | 'num_nf'
  | 'serie'
  | 'valor';

export type ColumnMap = Partial<Record<CampoSefaz, number>>;

const COLUMN_SYNONYMS: Readonly<Record<CampoSefaz, readonly string[]>> = {
  chave: ['chave', 'chaveacesso', 'chavedeacesso', 'chaveeletronica', 'chnfe', 'chave44'],
  situacao: ['situacao', 'status', 'situacaodoc', 'situacaodocumento', 'sit'],
  dt_emissao: ['dtemissao', 'dataemissao', 'data', 'emissao', 'dtemi'],
  dt_autorizacao: ['dtautorizacao', 'dataautorizacao', 'autorizacao', 'dtaut', 'dtautori'],
  num_nf: ['numnf', 'numero', 'nf', 'numeronf', 'numnota', 'numerodanota', 'ndoc', 'numeros'],
  serie: ['serie', 'ser'],
  valor: ['valor', 'valornf', 'valortotal', 'vltotal', 'vl', 'total'],
};

function normalize(header: string): string {
  return header
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove diacríticos
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Para cada coluna do header, atribui ao primeiro campo cujo
 * sinônimo for substring do nome normalizado.
 *
 * Coleta apenas o ÍNDICE da primeira coluna casada por campo —
 * planilhas SEFAZ duplicam "Número" e "Número da Nota", queremos
 * a primeira (a posicionalmente mais previsível).
 */
export function detectColumnMap(header: readonly string[]): ColumnMap {
  const map: ColumnMap = {};
  header.forEach((col, idx) => {
    const norm = normalize(col);
    if (norm.length === 0) return;
    for (const campo of Object.keys(COLUMN_SYNONYMS) as CampoSefaz[]) {
      if (map[campo] !== undefined) continue;
      const synonyms = COLUMN_SYNONYMS[campo];
      if (synonyms.some((s) => norm.includes(s))) {
        map[campo] = idx;
      }
    }
  });
  return map;
}
