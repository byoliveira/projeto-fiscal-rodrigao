import { Router } from 'express';

import type { ConfiguracaoController } from './controllers/configuracao.controller.js';

export function configuracaoRouter(controller: ConfiguracaoController): Router {
  const router = Router();
  router.get('/configuracao', controller.mostrarForm);
  router.post('/configuracao', controller.criar);
  return router;
}
