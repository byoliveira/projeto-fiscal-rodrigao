-- ─────────────────────────────────────────────────────────────────
-- Inicialização do Postgres: extensões e parâmetros de sessão.
-- Roda UMA vez no primeiro start de um volume vazio.
-- ─────────────────────────────────────────────────────────────────

-- pgcrypto: gen_random_uuid() (v4). UUID v7 será gerado em app
-- (BIGINT timestamp + random) e gravado como UUID nativo.
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- citext: case-insensitive text (útil para emails, códigos fiscais).
CREATE EXTENSION IF NOT EXISTS "citext";

-- pg_trgm: índice por similaridade para busca fuzzy (chaves, nomes).
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ── Parâmetros de sessão úteis em dev/test ──────────────────────────
-- Usa current_database() para funcionar com qualquer POSTGRES_DB
-- (rodrigao_fiscal em dev, rodrigao_fiscal_test em testes).
DO $$
DECLARE
  dbname text := current_database();
BEGIN
  EXECUTE format('ALTER DATABASE %I SET timezone TO %L', dbname, 'America/Sao_Paulo');
  EXECUTE format('ALTER DATABASE %I SET statement_timeout TO %L', dbname, '30s');
  EXECUTE format('ALTER DATABASE %I SET idle_in_transaction_session_timeout TO %L', dbname, '60s');
  EXECUTE format('ALTER DATABASE %I SET lock_timeout TO %L', dbname, '10s');
END $$;
