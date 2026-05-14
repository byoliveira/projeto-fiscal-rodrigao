/**
 * Factory do app Express. Toda a montagem da chain de middlewares
 * acontece aqui — main.ts só inicializa dependências e chama esta função.
 *
 * Ordem crítica dos middlewares:
 *   1. helmet           — headers de segurança
 *   2. requestContext   — cria RequestContext + x-request-id
 *   3. pino-http        — log de cada request
 *   4. static           — assets em /public
 *   5. body parsers     — só onde precisar (rotas que recebem POST)
 *   6. session          — sessão Redis-backed
 *   7. rotas            — registradas por quem chama buildApp
 *   8. notFoundHandler  — fallback para rotas sem match
 *   9. errorHandler     — captura tudo que escapou (DEVE ser o último)
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import ejsMate from 'ejs-mate';
import express, { type Application, type Router } from 'express';
import 'express-async-errors';
import helmet from 'helmet';

import { errorHandler, notFoundHandler } from './errors/http-error.js';
import { buildPinoHttpMiddleware } from './middlewares/pino-http.js';
import { requestContextMiddleware } from './middlewares/request-context.js';
import { buildSessionMiddleware } from './middlewares/session.js';
import { viewLocalsMiddleware } from './middlewares/view-locals.js';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const VIEWS_PATH = resolve(__dirname, '..', 'ui');
const PUBLIC_PATH = resolve(__dirname, '..', '..', '..', 'public');

export interface BuildAppOptions {
  /** Routers registrados em ordem antes do 404 handler. */
  readonly routes: readonly { readonly path: string; readonly router: Router }[];
  /** Diretórios extras de views (por módulo). Shared/ui é sempre incluído. */
  readonly viewDirs?: readonly string[];
}

export function buildApp(options: BuildAppOptions): Application {
  const app = express();

  // ── Views ────────────────────────────────────────────────────
  app.engine('ejs', ejsMate);
  app.set('view engine', 'ejs');
  // Ordem importa: o primeiro diretório onde a view existir é usado.
  // Por convenção, shared/ui vem primeiro (layouts/partials globais).
  app.set('views', [VIEWS_PATH, ...(options.viewDirs ?? [])]);
  app.set('trust proxy', 1); // confiamos no primeiro proxy reverso

  // ── Segurança ────────────────────────────────────────────────
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"], // refinar quando charts client-side entrarem
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          fontSrc: ["'self'", 'data:'],
        },
      },
    }),
  );

  // ── Contexto e observabilidade ────────────────────────────────
  app.use(requestContextMiddleware);
  app.use(buildPinoHttpMiddleware());

  // ── Static ───────────────────────────────────────────────────
  app.use('/public', express.static(PUBLIC_PATH, { maxAge: '7d', etag: true }));

  // ── Sessão ───────────────────────────────────────────────────
  app.use(buildSessionMiddleware());

  // ── Body parsers (limites conservadores; uploads usam busboy) ──
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // ── View locals (navItems, etc) — disponível em todas as views ──
  app.use(viewLocalsMiddleware);

  // ── Rotas registradas pelo chamador ──────────────────────────
  for (const { path, router } of options.routes) {
    app.use(path, router);
  }

  // ── 404 + error handler (nesta ordem) ────────────────────────
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
