-- 001_init
-- Funções reutilizáveis usadas por todas as migrations futuras.
--
-- Convenções do projeto:
--   • PKs em UUID v7 (gerados em app; coluna `id UUID PRIMARY KEY`)
--   • Toda tabela transacional tem `created_at` e `updated_at TIMESTAMPTZ`
--   • `set_updated_at()` é o trigger padrão para manter `updated_at` em sync

-- ─────────────────────────────────────────────────────────────────
-- Trigger function: atualiza updated_at em todo UPDATE
-- ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION set_updated_at() IS
  'Trigger BEFORE UPDATE — mantém updated_at sincronizado. Reaplicada em cada tabela com a coluna.';

-- ─────────────────────────────────────────────────────────────────
-- Helper: valida CHAR(44) como chave de acesso NF-e (44 dígitos)
-- Reutilizado por CHECK constraints em tabelas que armazenam chaves.
-- ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION is_chave_acesso_valida(chave TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT chave ~ '^[0-9]{44}$'
$$;

COMMENT ON FUNCTION is_chave_acesso_valida(TEXT) IS
  'Valida formato de chave de acesso NF-e (exatamente 44 dígitos). Use em CHECK constraints.';

-- ─────────────────────────────────────────────────────────────────
-- Helper: valida competência no formato MMYYYY (numérica)
-- ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION is_competencia_valida(mes SMALLINT, ano SMALLINT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT mes BETWEEN 1 AND 12 AND ano BETWEEN 2000 AND 2100
$$;

COMMENT ON FUNCTION is_competencia_valida(SMALLINT, SMALLINT) IS
  'Valida mês (1..12) e ano (2000..2100) de competência fiscal.';
