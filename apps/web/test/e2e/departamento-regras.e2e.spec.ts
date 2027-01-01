import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  MODO_USO,
  PERFIL_PRONTO,
  type ArquivoDto,
  type ClasseDto,
  type DepartmentListItemDto,
  type DocumentDto,
  type DossieDto,
  type TipoDocumentalDto,
  type UserDto,
} from '@ged/types';

import { pedirPelaSessao } from './support/api';
import { pessoaCom } from './support/convite';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { medir } from './support/medir';
import { connectApi } from './support/visual-api';
import { createModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE } from './support/visual-state';

/**
 * As regras do departamento na tela: Responsável, sigla travada, remoção recusada com oferta de inativar e o que
 * ele guarda aberto por link, só para leitura. Cria um departamento com o prefixo abaixo e o apaga no fim, com o
 * Arquivo e o Dossiê; o Documento passa ao Financeiro e vai para a Lixeira. Cria também uma pessoa com perfil só nele, que fica
 * desativada. Faz 2 logins.
 */

test.describe.configure({ mode: 'serial' });

const PREFIXO = 'Teste regras';
const NOME = `${PREFIXO} Arquivo morto`;
const PESSOA = { nome: 'Regina', email: 'e2e-regras@ged.local', password: 'Regras-e2e-2026!' };
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

let context: BrowserContext;
let page: Page;
let apiUrl = '';
let departamentoId = '';
let arquivo: ArquivoDto;
let dossie: DossieDto;
let documento: DocumentDto;
let responsavel = '';

const api = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(context, apiUrl + rota, { method, data });

const linha = () => page.getByRole('row').filter({ hasText: NOME });

async function acao(nome: string): Promise<void> {
  await linha().getByRole('button', { name: /^Ações de / }).click();
  await page.getByRole('menuitem', { name: nome }).click();
}

/** Pela Lixeira do RED: no GED, a exclusão pede outra pessoa para aprovar. */
async function excluirDocumentos(departamento: string): Promise<void> {
  const busca = new URLSearchParams({ departamentoId: departamento, search: PREFIXO, limit: '100' });
  const { data } = await api<{ data: readonly DocumentDto[] }>('GET', `/documents?${busca}`);
  if (data.length === 0) return;
  const modo = createModeSwitcher(await connectApi(context.request), ORIGINAL_MODE_FILE);
  try {
    await modo.ensure(MODO_USO.RED);
    for (const { id } of data) await api('DELETE', `/documents/${id}`, { motivo: 'Fim do e2e' });
  } finally {
    await modo.restore();
  }
}

async function limpar(): Promise<void> {
  const todos = await api<readonly DepartmentListItemDto[]>('GET', '/departments');
  const pessoa = (await api<readonly UserDto[]>('GET', '/users')).find(({ email }) => email === PESSOA.email);
  if (pessoa) {
    await api('PATCH', `/users/${pessoa.id}`, { departamentos: [] });
    if (pessoa.isActive) await api('PATCH', `/users/${pessoa.id}/status`, { isActive: false });
  }
  const fin = todos.find(({ nome }) => nome === 'Financeiro');
  for (const { id } of todos.filter(({ nome }) => nome.startsWith(PREFIXO))) {
    await api('PATCH', `/departments/${id}`, { isActive: true });
    const de = <T extends { id: string }>(rota: string) =>
      api<{ data: readonly T[] }>('GET', `${rota}?departamentoId=${id}&limit=100`).then(({ data }) => data);
    for (const d of await de<DocumentDto>('/documents')) {
      await api('PATCH', `/documents/${d.id}`, { dossieId: null, departamentoId: fin?.id });
    }
    for (const d of await de<DossieDto>('/dossies')) await api('DELETE', `/dossies/${d.id}`);
    for (const d of await de<ArquivoDto>('/arquivos')) await api('DELETE', `/arquivos/${d.id}`);
    await api('DELETE', `/departments/${id}`);
  }
  if (fin) await excluirDocumentos(fin.id);
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000);
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultNavigationTimeout(120_000);
  context.setDefaultTimeout(15_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  apiUrl = (await connectApi(context.request)).url;
  await limpar();

  departamentoId = (await api<{ id: string }>('POST', '/departments', { nome: NOME, sigla: 'E2ERG' })).id;
  responsavel = (await api<readonly { nome: string }[]>('GET', '/departments/responsaveis'))[0]?.nome ?? '';
  const classes = await api<readonly ClasseDto[]>('GET', '/classes');
  const classeId = classes.find((c) => c.folha && c.departamentoIds.length === 0)?.id;
  const [tipo] = await api<readonly TipoDocumentalDto[]>('GET', '/tipos-documentais');
  arquivo = await api<ArquivoDto>('POST', '/arquivos', { nome: `${PREFIXO} caixa`, departamentoId });
  dossie = await api<DossieDto>('POST', '/dossies', {
    nome: `${PREFIXO} pasta`, departamentoId, arquivoId: arquivo.id, ...(classeId && { classeId }),
  });
  documento = await pedirPelaSessao<DocumentDto>(context, `${apiUrl}/documents`, {
    method: 'POST',
    multipart: {
      nome: `${PREFIXO} contrato`, origem: 'NATO_DIGITAL', tipoDocumentalId: tipo?.id ?? '', departamentoId,
      fundamento: 'DADOS_PESSOAIS',
      ...(classeId && { classeId }),
      arquivo: { name: 'e2e.pdf', mimeType: 'application/pdf', buffer: PDF },
    },
  });
  await api('PATCH', `/documents/${documento.id}`, { dossieId: dossie.id });
  await pessoaCom(context.request, apiUrl, api, PESSOA, {
    perfilEmpresaId: null,
    departamentos: [{ departamentoId, perfilId: PERFIL_PRONTO.GESTOR_DOCUMENTAL }],
  });
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  if (apiUrl) await limpar();
  await context?.close();
});

test('o Responsável aparece na lista e a sigla fica travada depois do primeiro Arquivo', async () => {
  test.setTimeout(180_000);
  await page.goto('/admin/departamentos');
  await acao('Editar');
  const janela = page.getByRole('dialog', { name: 'Editar Departamento' });
  await expect(janela.getByLabel(/^Sigla/)).toHaveAttribute('readonly', '');
  await expect(janela.getByLabel(/^Sigla/)).toHaveAccessibleDescription(/já tem Arquivos/);
  await janela.getByRole('button', { name: /^Responsável/ }).click();
  await page.getByRole('option', { name: responsavel, exact: true }).click();
  await medir(page, '[data-dialog-panel]', 'regras-edicao');
  await janela.getByRole('button', { name: 'Salvar' }).click();
  await expect(janela).toHaveCount(0);
  await expect(linha()).toContainText(responsavel);
  await medir(page, 'main', 'regras-lista');
});

test('remover é recusado dizendo o que há, e a tela oferece inativar', async () => {
  test.setTimeout(180_000);
  await acao('Remover');
  await page.getByRole('dialog', { name: 'Remover departamento?' }).getByRole('button', { name: 'Remover' }).click();
  const recusa = page.getByRole('dialog', { name: 'Inativar em vez de remover?' });
  await expect(recusa).toContainText('Há: pessoas com perfil nele; Arquivos; Dossiês; Documentos, inclusive na Lixeira.');
  await medir(page, '[data-dialog-panel]', 'regras-recusa');
  await recusa.getByRole('button', { name: 'Inativar' }).click();
  await expect(recusa).toHaveCount(0);
  await expect(linha()).toContainText('Inativo');
});

test('o que ele guarda abre por link, só para leitura', async () => {
  test.setTimeout(240_000);
  const aviso = page.getByText(/é de um departamento inativo/);

  await page.goto(`/documents?arquivo=${arquivo.id}`);
  await expect(aviso).toBeVisible();
  await expect(page.getByRole('table', { name: 'Dossiês do arquivo' })).toContainText(`${PREFIXO} pasta`);
  await expect(page.getByRole('button', { name: 'Vincular dossiê' })).toHaveCount(0);
  await medir(page, 'main', 'regras-arquivo');

  await page.goto(`/documents?dossie=${dossie.id}`);
  await expect(aviso).toBeVisible();
  await expect(page.getByRole('table', { name: 'Documentos do dossiê' })).toContainText(`${PREFIXO} contrato`);
  await medir(page, 'main', 'regras-dossie');

  await page.goto(`/documents/${documento.id}`);
  await expect(aviso).toBeVisible();
  const acoes = page.getByRole('group', { name: 'Ações do documento' });
  await expect(acoes.getByRole('button')).toHaveCount(1);
  const download = page.waitForEvent('download');
  await acoes.getByRole('button', { name: 'Baixar' }).click();
  await download;
  await medir(page, 'main', 'regras-documento');
});

test('quem só tem perfil nele abre os itens por link, e nada mais', async ({ browser }) => {
  test.setTimeout(240_000);
  const dela = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const tela = await dela.newPage();
    const recusas: string[] = [];
    tela.on('response', (resposta) => {
      if (resposta.url().startsWith(apiUrl) && resposta.status() >= 400) recusas.push(`${resposta.status()} ${resposta.url()}`);
    });
    await tela.goto('/login');
    await tela.fill('[data-testid="email"]', PESSOA.email);
    await tela.fill('[data-testid="password"]', PESSOA.password);
    await tela.click('[data-testid="submit"]');
    await expect(tela).toHaveURL(/\/selecionar-departamento$/, { timeout: 60_000 });

    const aviso = tela.getByText(/é de um departamento inativo/);
    await tela.goto(`/documents/arquivos/${arquivo.id}`);
    await expect(tela).toHaveURL(new RegExp(`/documents\\?arquivo=${arquivo.id}$`));
    await expect(aviso).toBeVisible();
    await expect(tela.getByRole('tablist')).toHaveCount(0);
    await expect(tela.getByRole('main').getByRole('button', { name: /^(Novo|Vincular)/ })).toHaveCount(0);
    await medir(tela, 'main', 'regras-so-inativo');

    // Pelos cliques, do Arquivo ao Dossiê e ao Documento.
    await tela.getByRole('link', { name: `${PREFIXO} pasta`, exact: true }).click();
    await expect(tela.getByRole('table', { name: 'Documentos do dossiê' })).toBeVisible();
    await expect(aviso).toBeVisible();
    await tela.getByRole('link', { name: `${PREFIXO} contrato`, exact: true }).click();
    await expect(tela).toHaveURL(new RegExp(`/documents/${documento.id}$`));
    await expect(aviso).toBeVisible();
    const acoes = tela.getByRole('group', { name: 'Ações do documento' });
    await expect(acoes.getByRole('button')).toHaveCount(1);
    const download = tela.waitForEvent('download');
    await acoes.getByRole('button', { name: 'Baixar' }).click();
    await download;
    expect(recusas).toEqual([]);

    for (const rota of ['/', '/documents', '/documents?view=dossies', '/documents/upload', '/documents/lixeira', '/configuracoes']) {
      await tela.goto(rota);
      await expect(tela, rota).toHaveURL(/\/selecionar-departamento$/);
    }
  } finally {
    await dela.close();
  }
});

test('reativar devolve os atos', async () => {
  test.setTimeout(120_000);
  await api('PATCH', `/departments/${departamentoId}`, { isActive: true });
  await page.goto(`/documents/${documento.id}`);
  await expect(page.getByRole('button', { name: 'Alterar nível de acesso' })).toBeVisible();
  await expect(page.getByText(/é de um departamento inativo/)).toHaveCount(0);
});
