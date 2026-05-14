/**
 * Itens de navegação da sidebar. Mantidos como dado em TS (não em
 * EJS) para sobreviver a re-formatadores e ser tipo-checado.
 */
export interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly id: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/configuracao', label: 'Configuração', id: 'configuracao' },
  { href: '/importar', label: 'Importar arquivos', id: 'importar' },
  { href: '/auditoria', label: 'Painel de resultados', id: 'auditoria' },
  { href: '/health', label: 'Status do sistema', id: 'health' },
];
