import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { MODO_USO, type ModoUso } from '@ged/types';

import { hasAdminCredentials, loginAs, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { refreshSession } from './support/visual-check';
import { measureOverflow } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE } from './support/visual-state';

/**
 * Classificar documentos, Transferências e Exclusões pendentes (GED), com cliques reais, pelo
 * administrador e por um usuário comum (`E2E_USER_EMAIL` e `E2E_USER_PASSWORD`, sem a permissão
 * "classificar", que o teste dá e tira). O departamento (`E2E_DEPARTMENT`) precisa de três
 * Documentos avulsos sem Classe, de um Dossiê aberto com Classe, de aptos e de não aptos para
 * transferência; e a instância, de um Documento sem departamento protocolado por outra pessoa.
 * O que o teste classifica volta a ficar sem Classe, contando os dias a partir de hoje.
 */

test.describe.configure({ mode: 'serial' });

const USUARIO = {
  email: process.env['E2E_USER_EMAIL'] ?? '',
  password: process.env['E2E_USER_PASSWORD'] ?? '',
};
const PERMISSAO = 'DOCUMENTS_CLASSIFY';
const FILA = '/documents/classificar-documentos';
const TRANSFERENCIAS = '/documents/transferencias';
const EXCLUSOES = '/documents/exclusoes-pendentes';

interface Item {
  readonly id: string;
  readonly nome: string;
  readonly classeId: string | null;
  readonly departamentoId: string | null;
  readonly status?: string;
}
interface Pagina<T> {
  readonly data: readonly T[];
  readonly total: number;
}

let admin: BrowserContext;
let page: Page;
let comum: BrowserContext | undefined;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let token = '';
let departamentoId = '';
let desfazerPermissao: (() => Promise<void>) | undefined;
let avulsos: readonly Item[] = [];
const classificados = new Set<string>();

async function api<T>(method: string, path: string, data?: unknown): Promise<T> {
  const response = await admin.request.fetch(apiUrl + path, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(data === undefined ? {} : { data }),
  });
  if (!response.ok()) throw new Error(`${method} ${path}: ${response.status()} ${await response.text()}`);
  const json = (response.status() === 204 ? {} : await response.json()) as { data: T };
  return json.data;
}

async function passarAoModo(modoUso: ModoUso): Promise<void> {
  await modo?.ensure(modoUso);
  await refreshSession(admin, modoUso);
}

/** Entrar num Dossiê e sair dele deixa o Documento avulso outra vez sem Classe. */
async function tirarClasse(ids: Iterable<string>): Promise<void> {
  const { data } = await api<Pagina<Item>>('GET', `/dossies?departamentoId=${departamentoId}&limit=100`);
  const dossie = data.find((d) => d.classeId !== null && d.status === 'ABERTO');
  if (!dossie) throw new Error('O departamento precisa de um Dossiê aberto com Classe.');
  for (const id of ids) {
    await api('PATCH', `/documents/${id}`, { dossieId: dossie.id });
    await api('PATCH', `/documents/${id}`, { dossieId: null });
  }
}

const documentos = (tela: Page): Locator => tela.getByRole('region', { name: 'Documentos avulsos sem Classe' });
const linha = (tela: Page, nome: string): Locator => tela.getByRole('row').filter({ hasText: nome });
const lote = (tela: Page): Locator => tela.getByRole('region', { name: 'Classificar em lote' });
const aviso = (tela: Page, texto: string): Locator =>
  tela.locator('[data-sonner-toast]').filter({ hasText: texto }).first();

async function escolherClasse(escopo: Locator): Promise<void> {
  await escopo.getByRole('button', { name: 'Classe', exact: true }).click();
  await escopo.getByRole('option').first().click();
}

async function total(escopo: Page | Locator): Promise<number> {
  const texto = escopo.getByText(/^\d+ documentos? · Página/);
  await expect(texto).toBeVisible();
  return Number.parseInt(await texto.innerText(), 10);
}

const indicador = (nome: string): Locator =>
  page.getByRole('region', { name: 'Indicadores de transferência' }).getByRole('link', { name: new RegExp(`^${nome}`) });

async function valor(nome: string): Promise<number> {
  await expect(indicador(nome)).toHaveText(/\d/);
  return Number(/\d+/.exec(await indicador(nome).innerText())?.[0]);
}

async function entrarComoUsuarioComum(browser: Browser): Promise<Page> {
  comum = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  comum.setDefaultNavigationTimeout(120_000);
  const tela = await comum.newPage();
  await loginAs(tela, USUARIO.email, USUARIO.password);
  return tela;
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(240_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  admin = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  admin.setDefaultNavigationTimeout(120_000);
  page = await admin.newPage();
  await loginAsAdmin(page);
  const conexao = await connectApi(admin.request);
  apiUrl = conexao.url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste grava dados e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  const sessao = (await (await admin.request.get('/api/auth/session')).json()) as {
    user: { accessToken: string; selectedDepartmentId: string };
  };
  token = sessao.user.accessToken;
  departamentoId = sessao.user.selectedDepartmentId;
  modo = createModeSwitcher(conexao, ORIGINAL_MODE_FILE);
  await modo.restore();
  await passarAoModo(MODO_USO.GED);
  const { data } = await api<Pagina<Item>>('GET', `/classificar-documentos/documentos?departamentoId=${departamentoId}&limit=100`);
  avulsos = data.filter((d) => d.departamentoId === departamentoId).slice(0, 3);
  expect(avulsos, 'o departamento precisa de três avulsos sem Classe').toHaveLength(3);
});

test.afterAll(async () => {
  try {
    if (classificados.size > 0) await tirarClasse(classificados);
  } finally {
    await desfazerPermissao?.();
    await modo?.restore();
    await comum?.close();
    await admin?.close();
  }
});

test('lote recusado diz o que o impediu e não perde a seleção nem a Classe; sem o item, é classificado', async () => {
  test.setTimeout(120_000);
  const [primeiro, segundo] = avulsos as readonly [Item, Item, Item];
  await page.goto(FILA);
  const antes = await total(documentos(page));
  await page.getByRole('checkbox', { name: `Selecionar ${primeiro.nome}` }).click();
  await page.getByRole('checkbox', { name: `Selecionar ${segundo.nome}` }).click();
  await escolherClasse(lote(page));
  const classe = await lote(page).getByRole('button', { name: 'Classe', exact: true }).innerText();

  // Outra pessoa classifica o segundo enquanto a fila está aberta.
  const [folha] = (await api<readonly { id: string; codigo: string; folha: boolean; departamentoIds: readonly string[] }[]>('GET', '/classes'))
    .filter((c) => c.folha && classe.includes(c.codigo));
  await api('POST', '/classificar-documentos', { classeId: folha?.id, dossieIds: [], documentIds: [segundo.id] });
  classificados.add(segundo.id);

  await lote(page).getByRole('button', { name: 'Classificar 2 selecionados' }).click();
  const recusa = lote(page).getByRole('alert');
  await expect(recusa).toContainText('Nenhum item foi classificado.');
  await expect(recusa.getByRole('listitem')).toHaveCount(1);
  await expect(recusa.getByRole('listitem')).toContainText(segundo.nome);
  await expect(lote(page).getByRole('button', { name: 'Classe', exact: true })).toHaveText(classe);
  await expect(lote(page).getByRole('button', { name: 'Classificar 2 selecionados' })).toBeEnabled();
  await expect(page.getByRole('checkbox', { name: `Selecionar ${primeiro.nome}` })).toBeChecked();
  await expect(linha(page, segundo.nome)).toHaveCount(0);

  await recusa.getByRole('button', { name: 'Tirar da seleção' }).click();
  await expect(recusa).toHaveCount(0);
  await lote(page).getByRole('button', { name: 'Classificar 1 selecionado' }).click();
  classificados.add(primeiro.id);
  await expect(aviso(page, '1 documento classificado')).toBeVisible();
  await expect(linha(page, primeiro.nome)).toHaveCount(0);
  await expect.poll(() => total(documentos(page))).toBe(antes - 2);
  await expect(lote(page).getByRole('button', { name: 'Classificar selecionados' })).toBeDisabled();
});

test('cada item diz há quantos dias está sem Classe, e a ação da linha devolve o foco ao cancelar', async () => {
  const [, , terceiro] = avulsos as readonly [Item, Item, Item];
  await page.goto(FILA);
  await expect(linha(page, terceiro.nome)).toContainText(/desde hoje|há \d+ dias?/);
  const botao = page.getByRole('button', { name: `Classificar: ${terceiro.nome}` });
  await botao.click();
  await page.getByRole('dialog', { name: 'Classificar documento' }).getByRole('button', { name: 'Cancelar' }).click();
  await expect(botao).toBeFocused();
});

test('usuário comum: o que não pode classificar não é selecionável e diz por quê; o que pode, classifica', async ({ browser }) => {
  test.skip(USUARIO.email === '' || USUARIO.password === '', 'Requer E2E_USER_EMAIL/E2E_USER_PASSWORD');
  test.setTimeout(240_000);
  const [, , terceiro] = avulsos as readonly [Item, Item, Item];
  const usuario = (await api<readonly { id: string; email: string }[]>('GET', '/users')).find((u) => u.email === USUARIO.email);
  const permissao = (await api<readonly { id: string; nome: string }[]>('GET', '/permissions')).find((p) => p.nome === PERMISSAO);
  if (!usuario || !permissao) throw new Error('Usuário ou permissão não encontrados.');
  const atuais = await api<readonly { permissaoNome: string }[]>('GET', `/users/${usuario.id}/permissions`);
  if (!atuais.some((p) => p.permissaoNome === PERMISSAO)) {
    await api('POST', `/users/${usuario.id}/permissions`, { permissaoId: permissao.id });
    desfazerPermissao = () => api('DELETE', `/users/${usuario.id}/permissions/${permissao.id}`);
  }

  const tela = await entrarComoUsuarioComum(browser);
  await tela.goto(FILA);
  const alheio = documentos(tela).getByRole('row').filter({ hasText: 'só quem o protocolou' }).first();
  await expect(alheio).toContainText('Sem departamento');
  const caixa = alheio.getByRole('checkbox');
  await expect(caixa).toBeDisabled();
  await expect(caixa).toHaveAccessibleDescription(/só quem o protocolou ou um administrador pode classificar/);
  await expect(alheio.getByRole('button')).toHaveCount(0);

  await tela.getByRole('checkbox', { name: 'Selecionar todos os Documentos avulsos' }).click();
  await expect(caixa).not.toBeChecked();
  await expect(tela.getByRole('checkbox', { name: `Selecionar ${terceiro.nome}` })).toBeChecked();

  await tela.getByRole('button', { name: `Classificar: ${terceiro.nome}` }).click();
  const janela = tela.getByRole('dialog', { name: 'Classificar documento' });
  await escolherClasse(janela);
  await janela.getByRole('button', { name: 'Classificar' }).click();
  classificados.add(terceiro.id);
  await expect(aviso(tela, '1 documento classificado')).toBeVisible();
  await expect(linha(tela, terceiro.nome)).toHaveCount(0);

  await tela.goto(EXCLUSOES);
  await expect(tela.getByText('Você não tem permissão para aprovar exclusões.')).toBeVisible();
});

test('Transferências: totais da lista inteira, filtros no endereço, e sem Classe não transfere', async () => {
  test.setTimeout(120_000);
  await tirarClasse(classificados);
  classificados.clear();
  await page.goto(TRANSFERENCIAS);
  const emCorrente = await valor('Em Fase Corrente');
  const aptos = await valor('Aptos');
  expect(aptos).toBeGreaterThan(0);
  expect(aptos).toBeLessThan(emCorrente);
  expect(await total(page)).toBe(emCorrente);

  await page.getByRole('button', { name: 'Próxima' }).click();
  await expect(page.getByText(/Página 2 de/)).toBeVisible();
  expect([await valor('Em Fase Corrente'), await valor('Aptos')]).toEqual([emCorrente, aptos]);

  await indicador('Aptos').click();
  await expect(page).toHaveURL(/\?aptos=1$/);
  await expect.poll(() => total(page)).toBe(aptos);

  await page.getByRole('button', { name: 'Classe', exact: true }).click();
  await page.getByRole('option').nth(1).click();
  await expect(page).toHaveURL(/classe=/);
  await expect(page.getByText('Os totais contam só a Classe escolhida.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Mostrar apenas aptos' })).toBeChecked();
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(page).toHaveURL(new RegExp(`${TRANSFERENCIAS}$`));
  await expect(page.getByText('Todos os departamentos')).toHaveCount(0);

  const semClasse = linha(page, 'Classifique para transferir');
  for (let pagina = 1; ; pagina += 1) {
    await expect(page.getByText(`· Página ${pagina} de`)).toBeVisible(); // a lista desta página já chegou
    if ((await semClasse.count()) > 0) break;
    await page.getByRole('button', { name: 'Próxima' }).click();
  }
  await expect(semClasse.first()).toContainText('Não classificado');
  await expect(semClasse.first().getByRole('button', { name: /^Transferir/ })).toHaveCount(0);
  await expect(semClasse.first().getByRole('button', { name: /^Classificar/ })).toBeVisible();
});

test('no celular as três telas são cartões, sem rolagem lateral', async () => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 375, height: 800 });
  for (const rota of [FILA, TRANSFERENCIAS, EXCLUSOES]) {
    await page.goto(rota);
    await expect(page.locator('tbody').getByRole('row').first()).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Ações' })).toHaveCount(0);
    expect(await measureOverflow(page), rota).toBeNull();
  }
  await page.goto(FILA);
  await documentos(page).getByRole('checkbox', { name: /^Selecionar (?!todos)/ }).first().click();
  await expect(lote(page).getByRole('button', { name: 'Classificar 1 selecionado' })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('no RED as três telas não existem, e nenhuma lista é pedida', async () => {
  test.setTimeout(120_000);
  await passarAoModo(MODO_USO.RED);
  const pedidos: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith(`${apiUrl}/documents`) || request.url().startsWith(`${apiUrl}/classificar`)) {
      pedidos.push(request.url());
    }
  });
  for (const rota of [FILA, TRANSFERENCIAS, EXCLUSOES]) {
    await page.goto(rota);
    await expect(page.getByText('Disponível apenas no modo GED')).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);
  }
  expect(pedidos).toEqual([]);
});
