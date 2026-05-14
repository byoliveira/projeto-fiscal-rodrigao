-- 003_importacao
-- Aggregate Importacao + staging tables particionadas por import_id.
--
-- Decisões de modelagem:
--   • staging_sped_c100 e staging_sefaz_nfe são UNLOGGED — escritas
--     não vão para o WAL, ~5x mais rápidas. Reconstruíveis a partir
--     do arquivo original; não há perda real em caso de crash.
--   • PK (import_id, line_number) — particiona naturalmente os
--     dados por upload. Cleanup de uma importação não toca outras.
--   • Índices em chave (não-unique): uma chave pode estar em vários
--     uploads (re-import, mês seguinte). Postgres mantém B-tree
--     inclusive em UNLOGGED.
--   • valor BIGINT centavos. NEVER float.

CREATE TABLE importacao (
  id                  UUID         PRIMARY KEY,
  tipo                TEXT         NOT NULL,
  arquivo_nome        TEXT         NOT NULL,
  sha256              CHAR(64),
  tamanho_bytes       BIGINT,
  status              TEXT         NOT NULL,
  iniciado_em         TIMESTAMPTZ,
  finalizado_em       TIMESTAMPTZ,
  linhas_lidas        BIGINT       NOT NULL DEFAULT 0,
  registros_emitidos  BIGINT       NOT NULL DEFAULT 0,
  erros_ignorados     BIGINT       NOT NULL DEFAULT 0,
  mensagem_erro       TEXT,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),

  CONSTRAINT importacao_tipo_chk
    CHECK (tipo IN ('sped', 'sefaz_atual', 'sefaz_proximo')),

  CONSTRAINT importacao_status_chk
    CHECK (status IN ('pendente', 'lendo', 'concluida', 'falhou')),

  CONSTRAINT importacao_sha256_format_chk
    CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$'),

  CONSTRAINT importacao_contadores_nao_neg_chk
    CHECK (linhas_lidas >= 0 AND registros_emitidos >= 0 AND erros_ignorados >= 0)
);

COMMENT ON TABLE importacao IS
  'Cada upload de SPED/XLSX SEFAZ é uma Importacao com state machine pendente→lendo→concluida|falhou.';

CREATE TRIGGER importacao_set_updated_at
  BEFORE UPDATE ON importacao
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE INDEX importacao_status_idx ON importacao (status);
CREATE INDEX importacao_tipo_created_at_idx ON importacao (tipo, created_at DESC);

-- ─────────────────────────────────────────────────────────────────
-- Staging: SPED C100 (emissão própria + terceiros, classificação
-- de ind_emit fica no use case).
-- ─────────────────────────────────────────────────────────────────
CREATE UNLOGGED TABLE staging_sped_c100 (
  import_id        UUID     NOT NULL REFERENCES importacao(id) ON DELETE CASCADE,
  line_number      INTEGER  NOT NULL,
  chave            CHAR(44) NOT NULL,
  ind_oper         CHAR(1)  NOT NULL,
  ind_emit         CHAR(1)  NOT NULL,
  cod_sit          CHAR(2)  NOT NULL,
  serie            TEXT     NOT NULL,
  numero           TEXT     NOT NULL,
  dt_doc           TEXT     NOT NULL,
  dt_es            TEXT     NOT NULL,
  valor_centavos   BIGINT   NOT NULL,

  PRIMARY KEY (import_id, line_number),
  CONSTRAINT staging_sped_chave_format_chk CHECK (is_chave_acesso_valida(chave))
);

CREATE INDEX staging_sped_chave_idx ON staging_sped_c100 (chave);
CREATE INDEX staging_sped_import_idx ON staging_sped_c100 (import_id);

COMMENT ON TABLE staging_sped_c100 IS
  'UNLOGGED: dados reconstruíveis do arquivo original. Particionada por import_id; cleanup é DELETE WHERE import_id = ... barato.';

-- ─────────────────────────────────────────────────────────────────
-- Staging: SEFAZ XLSX rows
-- ─────────────────────────────────────────────────────────────────
CREATE UNLOGGED TABLE staging_sefaz_nfe (
  import_id        UUID     NOT NULL REFERENCES importacao(id) ON DELETE CASCADE,
  row_number       INTEGER  NOT NULL,
  chave            CHAR(44) NOT NULL,
  chave_raw        TEXT     NOT NULL,
  situacao         TEXT     NOT NULL,
  dt_emissao       DATE,
  dt_autorizacao   DATE,
  numero           TEXT     NOT NULL,
  serie            TEXT     NOT NULL,
  valor_centavos   BIGINT   NOT NULL,
  arquivo          TEXT     NOT NULL,

  PRIMARY KEY (import_id, row_number),
  CONSTRAINT staging_sefaz_chave_format_chk CHECK (is_chave_acesso_valida(chave))
);

CREATE INDEX staging_sefaz_chave_idx ON staging_sefaz_nfe (chave);
CREATE INDEX staging_sefaz_import_idx ON staging_sefaz_nfe (import_id);

COMMENT ON TABLE staging_sefaz_nfe IS
  'UNLOGGED: cada upload de planilha SEFAZ. CASCADE em importacao garante cleanup atômico.';
