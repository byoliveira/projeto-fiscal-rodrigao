/**
 * Injeta dados disponíveis em TODAS as views (navItems, etc).
 *
 * Mantém os EJS partials desacoplados de strings hardcoded —
 * controllers só precisam passar os locals específicos da rota.
 */
import type { NextFunction, Request, Response } from 'express';

import { NAV_ITEMS } from '../../ui/helpers/nav.js';

export function viewLocalsMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.locals['navItems'] = NAV_ITEMS;
  next();
}
