import { Router } from 'express';

import type { ImportacaoController } from './controllers/importacao.controller.js';

export function importacaoRouter(controller: ImportacaoController): Router {
  const router = Router();
  router.get('/importar', controller.mostrarForm);
  router.post('/importacoes/:tipo', controller.upload);
  router.get('/importacoes/:id', controller.obter);
  router.get('/importacoes/:id/eventos', controller.eventos);
  return router;
}
