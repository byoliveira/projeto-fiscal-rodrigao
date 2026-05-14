/**
 * Repositório PG para ConfiguracaoAuditoria.
 *
 * SQL puro via getDb() — participa automaticamente da unitOfWork()
 * em uso. Todas as queries são parametrizadas (anti SQL-injection).
 *
 * Mapeamento Row↔Aggregate é local; o domínio não conhece o schema.
 */
import { getDb } from '../../../../shared/database/index.js';
import { ValidationError } from '../../../../shared/kernel/error.js';
import { parseUUID } from '../../../../shared/kernel/uuid.js';
import type { UUID } from '../../../../shared/kernel/uuid.js';
import type { IConfiguracaoRepository } from '../../application/ports/configuracao-repository.port.js';
import { ConfiguracaoAuditoria } from '../../domain/configuracao-auditoria.js';
import { BeneficioFiscal } from '../../domain/value-objects/beneficio-fiscal.js';
import { Competencia } from '../../domain/value-objects/competencia.js';
import { RamoEmpresa } from '../../domain/value-objects/ramo-empresa.js';
import { ToleranciaCentavos } from '../../domain/value-objects/tolerancia-centavos.js';
import { UF } from '../../domain/value-objects/uf.js';

interface ConfiguracaoRow extends Record<string, unknown> {
  readonly id: string;
  readonly mes: number;
  readonly ano: number;
  readonly uf: string;
  readonly ramo: string;
  readonly beneficio_fiscal: string;
  readonly tolerancia_centavos: string; // BIGINT vem como string
  readonly validar_uf: boolean;
  readonly alerta_2000: boolean;
  readonly created_at: Date;
  readonly updated_at: Date;
}

function rowToAggregate(row: ConfiguracaoRow): ConfiguracaoAuditoria {
  // Reconstituição: parse tudo via VOs, lançando se DB tem dado inválido
  // (indica corrupção/bug — não é caminho de Result).
  const id = parseUUID(row.id);
  if (id.kind === 'err') throw new ValidationError(`UUID inválido no banco: ${row.id}`);

  const competencia = Competencia.parse({ mes: row.mes, ano: row.ano });
  if (competencia.kind === 'err') throw competencia.error;

  const uf = UF.parse(row.uf);
  if (uf.kind === 'err') throw uf.error;

  const ramo = RamoEmpresa.parse(row.ramo);
  if (ramo.kind === 'err') throw ramo.error;

  const beneficio = BeneficioFiscal.parse(row.beneficio_fiscal);
  if (beneficio.kind === 'err') throw beneficio.error;

  const tolerancia = ToleranciaCentavos.parse(Number.parseInt(row.tolerancia_centavos, 10));
  if (tolerancia.kind === 'err') throw tolerancia.error;

  return ConfiguracaoAuditoria.hydrate({
    id: id.value,
    competencia: competencia.value,
    uf: uf.value,
    ramo: ramo.value,
    beneficio: beneficio.value,
    toleranciaCentavos: tolerancia.value,
    validarUf: row.validar_uf,
    alerta2000: row.alerta_2000,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

const SQL_INSERT = `
  INSERT INTO configuracao_auditoria
    (id, mes, ano, uf, ramo, beneficio_fiscal, tolerancia_centavos, validar_uf, alerta_2000, created_at, updated_at)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
`;

const SQL_SELECT_BY_ID = `
  SELECT id, mes, ano, uf, ramo, beneficio_fiscal, tolerancia_centavos,
         validar_uf, alerta_2000, created_at, updated_at
    FROM configuracao_auditoria
   WHERE id = $1
`;

const SQL_SELECT_ATIVA = `
  SELECT id, mes, ano, uf, ramo, beneficio_fiscal, tolerancia_centavos,
         validar_uf, alerta_2000, created_at, updated_at
    FROM configuracao_auditoria
   ORDER BY created_at DESC
   LIMIT 1
`;

export class PgConfiguracaoRepository implements IConfiguracaoRepository {
  public async save(config: ConfiguracaoAuditoria): Promise<void> {
    await getDb().query(SQL_INSERT, [
      config.id,
      config.competencia.mes,
      config.competencia.ano,
      config.uf,
      config.ramo,
      BeneficioFiscal.toDbValue(config.beneficio),
      config.toleranciaCentavos,
      config.validarUf,
      config.alerta2000,
      config.createdAt,
      config.updatedAt,
    ]);
  }

  public async findById(id: UUID): Promise<ConfiguracaoAuditoria | null> {
    const result = await getDb().query<ConfiguracaoRow>(SQL_SELECT_BY_ID, [id]);
    const row = result.rows[0];
    return row ? rowToAggregate(row) : null;
  }

  public async findAtiva(): Promise<ConfiguracaoAuditoria | null> {
    const result = await getDb().query<ConfiguracaoRow>(SQL_SELECT_ATIVA);
    const row = result.rows[0];
    return row ? rowToAggregate(row) : null;
  }
}
