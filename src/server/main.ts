/**
 * Bootstrap do servidor.
 *
 * Ordem de inicialização:
 *   1. loadEnv (falha rápida se config inválida)
 *   2. initLogger
 *   3. initPool (pg) — testa conexão via SELECT 1
 *   4. initRedis — testa conexão via PING
 *   5. buildApp com rotas
 *   6. listen
 *   7. registra handlers de graceful shutdown
 */
import { CriarConfiguracaoUseCase } from '../modules/configuracao/application/use-cases/criar-configuracao.use-case.js';
import { ObterConfiguracaoAtivaUseCase } from '../modules/configuracao/application/use-cases/obter-configuracao-ativa.use-case.js';
import { PgConfiguracaoRepository } from '../modules/configuracao/infrastructure/persistence/pg-configuracao.repository.js';
import { ConfiguracaoController } from '../modules/configuracao/presentation/controllers/configuracao.controller.js';
import { configuracaoRouter } from '../modules/configuracao/presentation/router.js';
import { CONFIGURACAO_VIEWS_DIR } from '../modules/configuracao/presentation/views-path.js';
import { ImportarArquivoUseCase } from '../modules/importacao/application/use-cases/importar-arquivo.use-case.js';
import {
  ListarImportacoesRecentesUseCase,
  ObterImportacaoUseCase,
} from '../modules/importacao/application/use-cases/obter-importacao.use-case.js';
import { SefazXlsxParser } from '../modules/importacao/infrastructure/parsers/sefaz-xlsx.parser.js';
import { SpedC100Parser } from '../modules/importacao/infrastructure/parsers/sped-c100.parser.js';
import { PgImportacaoRepository } from '../modules/importacao/infrastructure/persistence/pg-importacao.repository.js';
import { PgStagingSefazWriter } from '../modules/importacao/infrastructure/persistence/pg-staging-sefaz.writer.js';
import { PgStagingSpedWriter } from '../modules/importacao/infrastructure/persistence/pg-staging-sped.writer.js';
import { ImportacaoController } from '../modules/importacao/presentation/controllers/importacao.controller.js';
import { importacaoRouter } from '../modules/importacao/presentation/router.js';
import { IMPORTACAO_VIEWS_DIR } from '../modules/importacao/presentation/views-path.js';
import { closeRedis, initRedis } from '../shared/cache/index.js';
import { loadEnv } from '../shared/config/env.js';
import { closePool, getPool, initPool } from '../shared/database/index.js';
import { buildApp } from '../shared/http/index.js';
import { initLogger } from '../shared/logger/index.js';

import { healthRouter } from './routes/health.js';

export const APP_NAME = 'rodrigao-fiscal' as const;

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const logger = initLogger();

  logger.info({ env: env.NODE_ENV, port: env.PORT }, 'iniciando aplicação');

  initPool();
  await getPool().query('SELECT 1'); // smoke-test síncrono
  logger.info('postgres conectado');

  const redis = initRedis();
  await redis.ping();
  logger.info('redis conectado');

  // ── Composition root: instancia módulos com suas dependências ──
  const configRepo = new PgConfiguracaoRepository();
  const configController = new ConfiguracaoController(
    new CriarConfiguracaoUseCase(configRepo),
    new ObterConfiguracaoAtivaUseCase(configRepo),
  );

  const importRepo = new PgImportacaoRepository();
  const importController = new ImportacaoController(
    new ImportarArquivoUseCase(
      importRepo,
      new SpedC100Parser(),
      new SefazXlsxParser(),
      new PgStagingSpedWriter(),
      new PgStagingSefazWriter(),
    ),
    new ObterImportacaoUseCase(importRepo),
    new ListarImportacoesRecentesUseCase(importRepo),
  );

  const app = buildApp({
    routes: [
      { path: '/', router: healthRouter() },
      { path: '/', router: configuracaoRouter(configController) },
      { path: '/', router: importacaoRouter(importController) },
    ],
    viewDirs: [CONFIGURACAO_VIEWS_DIR, IMPORTACAO_VIEWS_DIR],
  });

  const server = app.listen(env.PORT, () => {
    const url = `http://localhost:${String(env.PORT)}`;
    logger.info({ url, pid: process.pid }, 'servidor escutando');
    // Linha extra direto no stdout — terminais modernos transformam
    // a URL em link clicável (cmd/ctrl + click).
    process.stdout.write(
      `\n  ➜  Local:    ${url}\n  ➜  Health:   ${url}/health\n  ➜  Config:   ${url}/configuracao\n\n`,
    );
  });

  // ── Graceful shutdown ─────────────────────────────────────────
  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'iniciando graceful shutdown');
    server.close((err) => {
      if (err) logger.error({ err }, 'erro fechando HTTP server');
    });

    // Fecha conexões em paralelo, com timeout duro de 10s.
    const result = await Promise.race([
      Promise.allSettled([closePool(), closeRedis()]),
      new Promise<'timeout'>((resolve) =>
        setTimeout(() => {
          resolve('timeout');
        }, 10_000),
      ),
    ]);

    if (result === 'timeout') {
      logger.warn('shutdown timeout — forçando exit');
      process.exit(1);
    }

    logger.info('shutdown concluído');
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'uncaughtException');
    process.exit(1);
  });

  process.on('unhandledRejection', (reason) => {
    logger.fatal({ reason }, 'unhandledRejection');
    process.exit(1);
  });
}

bootstrap().catch((err: unknown) => {
  // Logger pode não estar pronto — usa console como último recurso.
  console.error('[boot] falha:', err);
  process.exit(1);
});
