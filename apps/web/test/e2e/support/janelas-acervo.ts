import { expect, type Locator, type Page } from '@playwright/test';

import { MODO_USO, type ModoUso } from '@ged/types';

/** Cada janela do Acervo e das telas documentais, e o clique que a abre. */
export interface JanelaAcervo {
  readonly nome: string;
  /** `[documentoId]` e `[arquivoId]` são trocados por itens que já existem. */
  readonly rota: string;
  readonly titulo: string | RegExp;
  readonly modo?: ModoUso;
  /** Nome do botão que abre, ou do menu com a ação que abre, e que recebe o foco de volta. */
  readonly botao: string | RegExp;
  /** Item do menu `botao` que abre a janela. */
  readonly acao?: string;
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

const motivo = (rotulo: string) => ({
  preencher: (janela: Locator) => janela.getByLabel(rotulo).fill(NOME),
  digitado: (janela: Locator) => janela.getByLabel(rotulo),
  valor: NOME,
});
const nome = { preencher: nomear, digitado: campoNome, valor: NOME };

const MENU = /^Ações de /;

export const JANELAS_ACERVO: readonly JanelaAcervo[] = [
  { nome: 'arquivo-novo', rota: '/documents/arquivos', titulo: 'Novo Arquivo', botao: 'Novo Arquivo', ...nome },
  { nome: 'arquivo-editar', rota: '/documents?arquivo=[arquivoId]', titulo: /^Editar Arquivo /, botao: MENU, acao: 'Editar', ...nome },
  {
    nome: 'arquivo-digital',
    rota: '/documents/arquivos',
    titulo: 'Novo Arquivo',
    botao: 'Novo Arquivo',
    preencher: async (janela, page) => {
      await nomear(janela);
      await escolher(page, janela.getByLabel('Localização física'), /Sala/);
      await escolher(page, janela.getByLabel('Suporte'), /Digital/);
      await expect(janela.getByLabel('Localização física')).toHaveCount(0);
      await expect(janela.getByText(/não será gravado/)).toBeVisible();
    },
    digitado: campoNome,
    valor: NOME,
  },
  {
    nome: 'arquivo-reabrir',
    rota: '/documents?view=arquivos',
    titulo: 'Reabrir arquivo?',
    botao: MENU,
    acao: 'Reabrir',
    simular: { api: /:\d+\/arquivos\?/, campos: { status: 'ENCERRADO' } },
    ...motivo('Motivo da reabertura'),
  },
  {
    nome: 'dossie-novo',
    rota: '/documents?view=dossies',
    titulo: 'Novo Dossiê',
    botao: 'Novo Dossiê',
    preencher: async (janela, page) => {
      await nomear(janela);
      await escolher(page, janela.getByLabel(/^(Classe|Categoria \(opcional\))$/), /010\.1/);
    },
    digitado: campoNome,
    valor: NOME,
  },
  {
    nome: 'dossie-vincular',
    rota: '/documents?arquivo=[arquivoId]',
    titulo: 'Novo Dossiê',
    botao: 'Vincular dossiê',
    preencher: async (janela, page) => {
      await expect(janela.getByLabel('Arquivo', { exact: true })).toHaveText(/ — /);
      await nomear(janela);
      await escolher(page, janela.getByLabel(/^(Classe|Categoria \(opcional\))$/), /010\.1/);
    },
    digitado: campoNome,
    valor: NOME,
  },
  { nome: 'dossie-editar', rota: '/documents?view=dossies', titulo: 'Editar Dossiê', botao: MENU, acao: 'Editar', ...nome },
  {
    nome: 'dossie-reabrir',
    rota: '/documents?view=dossies',
    titulo: 'Reabrir dossiê?',
    botao: MENU,
    acao: 'Reabrir',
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
    botao: MENU,
    acao: 'Recusar',
    simular: {
      api: /:\d+\/documents\/exclusoes-pendentes\?(?!_rsc)/,
      campos: {
        exclusaoPendente: { solicitadaEm: '2026-06-15T12:00:00Z', solicitadaPor: 'outro', motivo: 'Duplicado' },
        acoes: ['APROVAR_EXCLUSAO'],
      },
    },
    ...motivo('Motivo da recusa'),
  },
  {
    // Um apto: antes do prazo, a janela pediria também a justificativa.
    nome: 'transferir',
    rota: '/documents/transferencias?aptos=1',
    titulo: 'Transferir e gerar a guia?',
    modo: MODO_USO.GED,
    botao: /^Transferir: /,
    preencher: (janela, page) => escolher(page, janela.getByLabel('Novo local'), /Sala/),
  },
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
