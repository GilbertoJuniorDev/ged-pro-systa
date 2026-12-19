import type { Locator, Page } from '@playwright/test';

/** Cada janela das telas de administração e o caminho de cliques até ela. */
export interface JanelaAdmin {
  readonly nome: string;
  readonly rota: string;
  /** Nome acessível da janela. */
  readonly titulo: string;
  readonly tipo: 'formulario' | 'confirmacao' | 'leitura';
  /** Cliques antes do botão que abre. */
  readonly preparar?: (page: Page) => Promise<void>;
  readonly origem: (page: Page) => Locator;
  /** A linha da Auditoria ainda não recebe foco, então não há a quem devolvê-lo. */
  readonly origemSemFoco?: boolean;
}

const botao = (nome: string | RegExp) => (page: Page) =>
  page.locator('main').getByRole('button', { name: nome, exact: true }).first();

/** O primeiro item da árvore; a Classe precisa ser folha para ter Temporalidade. */
const escolherNaArvore = (lista: string, item: RegExp) => async (page: Page) => {
  await page.getByRole('list', { name: lista }).getByRole('button', { name: item }).first().click();
};
const classe = escolherNaArvore('Plano de Classificação', /010\.1/);
const local = escolherNaArvore('Endereçamento', /./);

export const JANELAS_ADMIN: readonly JanelaAdmin[] = [
  { nome: 'departamento-novo', rota: '/admin/departamentos', titulo: 'Novo Departamento', tipo: 'formulario', origem: botao('Novo Departamento') },
  { nome: 'departamento-editar', rota: '/admin/departamentos', titulo: 'Editar Departamento', tipo: 'formulario', origem: botao('Editar') },
  { nome: 'departamento-remover', rota: '/admin/departamentos', titulo: 'Remover departamento?', tipo: 'confirmacao', origem: botao('Remover') },
  { nome: 'modulo-novo', rota: '/admin/modulos', titulo: 'Novo Módulo', tipo: 'formulario', origem: botao('Novo Módulo') },
  { nome: 'modulo-editar', rota: '/admin/modulos', titulo: 'Editar Módulo', tipo: 'formulario', origem: botao('Editar') },
  { nome: 'modulo-remover', rota: '/admin/modulos', titulo: 'Remover módulo?', tipo: 'confirmacao', origem: botao('Remover') },
  { nome: 'permissao-nova', rota: '/admin/permissoes', titulo: 'Nova Permissão', tipo: 'formulario', origem: botao('Nova Permissão') },
  { nome: 'permissao-editar', rota: '/admin/permissoes', titulo: 'Editar Permissão', tipo: 'formulario', origem: botao('Editar') },
  { nome: 'permissao-remover', rota: '/admin/permissoes', titulo: 'Remover permissão?', tipo: 'confirmacao', origem: botao('Remover') },
  { nome: 'usuario-editar', rota: '/admin/users', titulo: 'Editar Usuário', tipo: 'formulario', origem: (page) => page.locator('main button[aria-label="Editar usuário"]:enabled:visible').first() },
  { nome: 'usuario-permissoes', rota: '/admin/users', titulo: 'Permissões', tipo: 'leitura', origem: botao('Gerenciar permissões') },
  { nome: 'usuario-excluir', rota: '/admin/users', titulo: 'Excluir usuário', tipo: 'confirmacao', origem: (page) => page.locator('main button[aria-label="Excluir usuário"]:enabled:visible').first() },
  { nome: 'local-novo', rota: '/admin/enderecamento', titulo: 'Novo local', tipo: 'formulario', origem: botao('Novo local') },
  { nome: 'local-editar', rota: '/admin/enderecamento', titulo: 'Editar local', tipo: 'formulario', preparar: local, origem: botao('Editar') },
  { nome: 'tipo-novo', rota: '/admin/tipos-documentais', titulo: 'Novo Tipo documental', tipo: 'formulario', origem: botao('Novo Tipo documental') },
  { nome: 'tipo-editar', rota: '/admin/tipos-documentais', titulo: 'Editar Tipo documental', tipo: 'formulario', origem: botao('Editar') },
  { nome: 'classe-nova', rota: '/admin/plano-classificacao', titulo: 'Nova Classe', tipo: 'formulario', origem: botao('Nova Classe') },
  { nome: 'classe-editar', rota: '/admin/plano-classificacao', titulo: 'Editar Classe', tipo: 'formulario', preparar: classe, origem: botao('Editar') },
  { nome: 'temporalidade', rota: '/admin/plano-classificacao', titulo: 'Nova versão da Temporalidade', tipo: 'formulario', preparar: classe, origem: botao('Publicar nova versão') },
  { nome: 'pagamento', rota: '/admin/assinatura', titulo: 'Registrar Pagamento', tipo: 'formulario', origem: botao('Registrar pagamento') },
  { nome: 'assinatura-cancelar', rota: '/admin/assinatura', titulo: 'Cancelar assinatura?', tipo: 'confirmacao', origem: botao('Cancelar') },
  { nome: 'auditoria', rota: '/admin/audit-logs', titulo: 'Detalhes do log', tipo: 'leitura', origem: (page) => page.locator('main tbody tr:has-text("diff")').first(), origemSemFoco: true },
  { nome: 'erro', rota: '/admin/logs', titulo: 'API · ERROR', tipo: 'leitura', origem: botao('Detalhes') },
];

const ERRO_DE_EXEMPLO = {
  id: 'erro-e2e', source: 'api', level: 'error', message: 'Falha ao gravar o documento no armazenamento', code: 'STORAGE_ERROR',
  statusCode: 500, stack: `Error: Falha ao gravar\n${'    at S3StorageService.gravar (/app/apps/api/src/modules/storage/s3-storage.service.ts:120:15)\n'.repeat(12)}`,
  url: `/documents/upload?origem=${'x'.repeat(120)}`, method: 'POST', userId: 'b7f1a1de-0000-4000-8000-000000000001',
  userEmail: 'admin@ged.local', requestId: 'req-1', ip: '10.0.0.1', userAgent: 'Mozilla/5.0', context: { tentativa: 3 },
  createdAt: '2026-06-15T12:00:00Z',
};

const VALOR_LONGO = { caminho: 'x'.repeat(160) };
const AUDITORIA_DE_EXEMPLO = {
  id: 'b7f1a1de-0000-4000-8000-000000000002', usuarioId: 'b7f1a1de-0000-4000-8000-000000000001', acao: 'ATUALIZAR_USUARIO',
  entidade: 'user', entidadeId: 'b7f1a1de-0000-4000-8000-000000000003', ipCliente: '10.0.0.1', userAgent: 'Mozilla/5.0',
  dadosAnteriores: { igual: VALOR_LONGO, removido: VALOR_LONGO, alterado: 'antes' },
  dadosNovos: { igual: VALOR_LONGO, adicionado: VALOR_LONGO, alterado: VALOR_LONGO },
  createdAt: '2026-06-15T12:00:00Z',
};

/**
 * Uma instância sã não tem erro registrado, e a Auditoria real muda a cada execução: as duas
 * listas são respondidas pelo teste, com valores longos, que são os que estouram a janela.
 */
export async function simularRegistros(page: Page): Promise<void> {
  for (const [rota, registro] of [
    [/\/error-logs(\?|$)/, ERRO_DE_EXEMPLO],
    [/:\d+\/audit-logs(\?|$)/, AUDITORIA_DE_EXEMPLO],
  ] as const) {
    await page.route(rota, (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({
            headers: { 'access-control-allow-origin': '*' },
            json: { success: true, data: { data: [registro], total: 1, page: 1, limit: 20 } },
          })
        : route.fallback(),
    );
  }
}

export async function abrirJanela(page: Page, alvo: JanelaAdmin): Promise<Locator> {
  await alvo.origem(page).click();
  const janela = page.getByRole('dialog', { name: alvo.titulo, exact: true });
  await janela.waitFor();
  return janela;
}
