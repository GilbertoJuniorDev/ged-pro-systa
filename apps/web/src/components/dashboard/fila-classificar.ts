/**
 * Atalho para a fila Classificar documentos. Quem o usa mostra `itensPendentesClassificacao`, que
 * é o total dessa fila, e só o oferece a quem tem o módulo e a permissão que a tela exige.
 */
export const FILA_CLASSIFICAR = {
  href: '/documents/classificar-documentos',
  permissao: 'DOCUMENTS_CLASSIFY',
} as const;
