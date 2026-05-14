-- 001_init.down
-- Reverte a migration 001_init removendo as funções utilitárias.

DROP FUNCTION IF EXISTS is_competencia_valida(SMALLINT, SMALLINT);
DROP FUNCTION IF EXISTS is_chave_acesso_valida(TEXT);
DROP FUNCTION IF EXISTS set_updated_at();
