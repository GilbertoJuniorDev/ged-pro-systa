import type { Locator, Page } from '@playwright/test';

import { MODO_USO, type ModoUso } from '@ged/types';

/** Cada janela do Acervo e das telas documentais, e o clique que a abre. */
export interface JanelaAcervo {
  readonly nome: string;
  /** `[documentoId]` e `[arquivoId]` são trocados por itens que já existem. */
  readonly rota: string;
  readonly titulo: string | RegExp;
  readonly modo?: ModoUso;
  /** Nome do botão que abre, e que recebe o foco de volta. */
  readonly botao: string;
  /** Estado que os dados de exemplo não têm: os campos são trocados na resposta da API. */
  readonly simular?: { readonly api: RegExp; readonly campos: Record<string, unknown> };
  /** Ausente numa confirmação. Muda a janela até ela poder ser enviada. */
  readonly preencher?: (janela: Locator, page: Page) => Promise<void>;
  /** O que foi digitado continua lá. */
  readonly digitado?: (janela: Locator) => Locator;
  readonly valor?: string;
}

const NOME = 'Alterado pelo teste';
const campoNome = (janela: Locator) => janela.getByLabel(/^Nome/);
const nomear = (janela: Locator) => campoNome(janela).fill(NOME);

async function escolher(page: Page, campo: Locator, opcao: RegExp): Promise<void> {
  await campo.click();
  await page.locator('[popover]:popover-open').getByRole('option', { name: opcao }).first().click();
}

/** Sem Departamento ativo, o administrador escolhe o departamento na própria janela. */
async function nomearEEscolherDepartamento(janela: Locator, page: Page): Promise<void> {
  await nomear(janela);
  const departamento = janela.getByRole('button', { name: 'Selecionar departamento…' });
  if (await departamento.isVisible()) await escolher(page, departamento, /Financeiro/);
}

const motivo = (rotulo: string) => ({
  preencher: (janela: Locator) => janela.getByLabel(rotulo).fill(NOME),
  digitado: (janela: Locator) => janela.getByLabel(rotulo),
  valor: NOME,
});
const nome = { preencher: nomear, digitado: campoNome, valor: NOME };

export const JANELAS_ACERVO: readonly JanelaAcervo[] = [
  { nome: 'arquivo-novo', rota: '/documents/arquivos', titulo: 'Novo Arquivo', botao: 'Novo Arquivo', ...nome, preencher: nomearEEscolherDepartamento },
  { nome: 'arquivo-editar', rota: '/documents/arquivos/[arquivoId]', titulo: /^Editar Arquivo /, botao: 'Editar', ...nome },
  {
    nome: 'arquivo-reabrir',
    rota: '/documents?view=arquivos',
    titulo: 'Reabrir arquivo?',
    botao: 'Reabrir',
    simular: { api: /:\d+\/arquivos\?/, campos: { status: 'ENCERRADO' } },
    ...motivo('Motivo da reabertura'),
  },
  {
    nome: 'dossie-novo',
    rota: '/documents?view=dossies',
    titulo: 'Novo Dossiê',
    botao: 'Novo Dossiê',
    preencher: async (janela, page) => {
      await nomearEEscolherDepartamento(janela, page);
      await escolher(page, janela.getByLabel('Classe', { exact: true }), /010\.1/);
    },
    digitado: campoNome,
    valor: NOME,
  },
  { nome: 'dossie-editar', rota: '/documents?view=dossies', titulo: 'Editar Dossiê', botao: 'Editar', ...nome },
  {
    nome: 'dossie-reabrir',
    rota: '/documents?view=dossies',
    titulo: 'Reabrir dossiê?',
    botao: 'Reabrir',
    simular: { api: /:\d+\/dossies\?/, campos: { status: 'ENCERRADO' } },
    ...motivo('Motivo da reabertura'),
  },
  {
    nome: 'classificacao',
    rota: '/documents/[documentoId]',
    titulo: 'Alterar classificação',
    botao: 'Alterar classificação',
    preencher: (janela, page) =>
      escolher(page, janela.getByText('Dossiê', { exact: true }).locator('..').getByRole('button'), /Nenhum \(avulso\)/),
  },
  {
    nome: 'nivel-de-acesso',
    rota: '/documents/[documentoId]',
    titulo: 'Alterar nível de acesso',
    botao: 'Alterar nível de acesso',
    preencher: async (janela, page) => {
      await escolher(page, janela.locator('button:has(svg.lucide-chevron-down)').first(), /Público/);
      await janela.getByLabel('Exibir no portal público como destaque').check();
    },
  },
  {
    nome: 'exclusao-recusar',
    rota: '/documents/exclusoes-pendentes',
    titulo: 'Recusar pedido de exclusão?',
    modo: MODO_USO.GED,
    botao: 'Recusar',
    simular: {
      api: /:\d+\/documents\/exclusoes-pendentes\?(?!_rsc)/,
      campos: { exclusaoPendente: { solicitadaEm: '2026-06-15T12:00:00Z', solicitadaPor: 'outro', motivo: 'Duplicado' } },
    },
    ...motivo('Motivo da recusa'),
  },
  { nome: 'transferir', rota: '/documents/transferencias', titulo: 'Transferir documento?', modo: MODO_USO.GED, botao: 'Transferir' },
];

/** Troca os campos em todos os itens da lista que a API devolve. */
export async function simularCampos(page: Page, { api, campos }: NonNullable<JanelaAcervo['simular']>): Promise<void> {
  await page.route(api, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const json = (await response.json()) as { data: { data: readonly object[] } };
    return route.fulfill({
      response,
      json: { ...json, data: { ...json.data, data: json.data.data.map((item) => ({ ...item, ...campos })) } },
    });
  });
}
