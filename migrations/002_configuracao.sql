-- 002_configuracao
-- Aggregate Configuracao do contexto AuditoriaSefazSped.

CREATE TABLE configuracao_auditoria (
  id                   UUID         PRIMARY KEY,
  mes                  SMALLINT     NOT NULL,
  ano                  SMALLINT     NOT NULL,
  uf                   CHAR(2)      NOT NULL,
  ramo                 TEXT         NOT NULL,
  beneficio_fiscal     TEXT         NOT NULL DEFAULT 'sem',
  tolerancia_centavos  BIGINT       NOT NULL DEFAULT 1,
  validar_uf           BOOLEAN      NOT NULL DEFAULT TRUE,
  alerta_2000          BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),

  CONSTRAINT configuracao_competencia_chk
    CHECK (is_competencia_valida(mes, ano)),

  CONSTRAINT configuracao_uf_chk
    CHECK (uf ~ '^[0-9]{2}$'),

  CONSTRAINT configuracao_ramo_chk
    CHECK (ramo IN ('Comércio Varejista', 'Comércio Atacadista', 'Indústria')),

  CONSTRAINT configuracao_beneficio_chk
    CHECK (beneficio_fiscal IN ('sem', 'compete-atacadista')),

  CONSTRAINT configuracao_tolerancia_chk
    CHECK (tolerancia_centavos >= 0 AND tolerancia_centavos <= 1000000)
);

COMMENT ON TABLE configuracao_auditoria IS
  'Configuração de uma auditoria: competência, UF, perfil fiscal e tolerâncias. Imutável por convenção do domínio (criar nova em vez de editar).';

-- Trigger updated_at (definida em 001_init)
CREATE TRIGGER configuracao_auditoria_set_updated_at
  BEFORE UPDATE ON configuracao_auditoria
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- Índice para "última configuração criada" (consulta dominante da UI).
-- UUID v7 já é ordenável temporalmente; índice em created_at DESC
-- ajuda a ORDER BY created_at LIMIT 1 mesmo em datasets grandes.
CREATE INDEX configuracao_auditoria_created_at_idx
  ON configuracao_auditoria (created_at DESC);
