/** Rótulos e descrições PT-BR para permissões — fonte única para listagens de admin. */
export const PERMISSION_LABELS: Record<string, { label: string; description: string }> = {
  LOGS_VIEW: { label: 'Ver logs do sistema', description: 'Visualizar logs de erro do sistema.' },
  SETTINGS_VIEW: { label: 'Ver configurações', description: 'Visualizar as configurações do sistema.' },
  SETTINGS_EDIT: { label: 'Editar configurações', description: 'Alterar as configurações do sistema.' },
  MODO_USO_CHANGE: {
    label: 'Trocar modo de uso',
    description: 'Trocar o Modo de uso de RED para GED. A volta para RED é só pelo Super Admin.',
  },
  DOCUMENTS_MANAGE_CONFIDENTIALITY: {
    label: 'Gerenciar nível de acesso',
    description: 'Definir quem pode acessar documentos sigilosos.',
  },
  DOCUMENTS_CREATE: { label: 'Criar documentos', description: 'Enviar novos documentos ao sistema.' },
  DOCUMENTS_EDIT: { label: 'Editar documentos', description: 'Editar e transferir documentos existentes.' },
  DOCUMENTS_DELETE: { label: 'Excluir documentos', description: 'Enviar documentos à Lixeira, com motivo, e restaurá-los em até 30 dias.' },
  DOCUMENTS_APPROVE_DELETE: {
    label: 'Aprovar exclusão',
    description:
      'No GED, aprovar ou recusar pedidos de exclusão de documentos protocolados por erro. Ninguém aprova o próprio pedido.',
  },
  DOCUMENTS_CLASSIFY: {
    label: 'Classificar documentos',
    description: 'Atribuir Classe, em lote, a Dossiês e Documentos da fila Classificar documentos.',
  },
  DOSSIES_MANAGE: { label: 'Gerenciar dossiês', description: 'Criar, editar e remover dossiês.' },
  ARQUIVOS_MANAGE: {
    label: 'Gerenciar arquivos',
    description: 'Criar, editar, encerrar e remover arquivos e manter o Endereçamento.',
  },
  DOCUMENT_SERIES_MANAGE: {
    label: 'Gerenciar Plano de Classificação',
    description: 'Criar, editar e remover Classes e publicar Temporalidades.',
  },
};

function fallbackLabel(nome: string): string {
  return nome
    .toLowerCase()
    .split('_')
    .map((w) => w[0]?.toUpperCase() + w.slice(1))
    .join(' ');
}

export function permissionLabel(
  nome: string,
  descricao?: string | null,
): { label: string; description: string } {
  const known = PERMISSION_LABELS[nome];
  if (known) return known;
  return { label: fallbackLabel(nome), description: descricao ?? 'Sem descrição.' };
}
