/**
 * Path absoluto do diretório de views do módulo.
 * Exportado para que main.ts possa registrá-lo no Express.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

export const CONFIGURACAO_VIEWS_DIR = resolve(__dirname, 'views');
