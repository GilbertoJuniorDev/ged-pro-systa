import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

import { MODO_USO, type ClasseDto, type ModoUso, type TemporalidadeDto } from '@ged/types';

import { hasAdminCredentials, loginAs, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { refreshSession } from './support/visual-check';
import { measureOverflow } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Plano de Classificação (no RED, Categorias) e Tabela de Temporalidade com mouse, teclado e toque
 * reais, pelo administrador e por um usuário comum (`E2E_USER_EMAIL` e `E2E_USER_PASSWORD`, sem a
 * permissão de gerir o Plano, que o teste dá e tira). Cria e apaga as próprias Classes, de código
 * `T71`. Publicar uma Temporalidade é irreversível: aqui o envio é interceptado. 2 logins.
 */

test.describe.configure({ mode: 'serial' });

const USUARIO = {
  email: process.env['E2E_USER_EMAIL'] ?? '',
  password: process.env['E2E_USER_PASSWORD'] ?? '',
};
const PERMISSAO = 'DOCUMENT_SERIES_MANAGE';
const PLANO = '/documents/classificacao';
const TABELA = '/documents/temporalidade';
const DESKTOP = { width: 1280, height: 800 };
const CELULAR = { width: 375, height: 667 };

let admin: BrowserContext;
let page: Page;
let comum: BrowserContext | undefined;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let token = '';
let desfazerPermissao: (() => Promise<void>) | undefined;

async function api<T>(method: string, caminho: string, data?: unknown): Promise<T> {
  const response = await admin.request.fetch(apiUrl + caminho, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(data === undefined ? {} : { data }),
  });
  if (!response.ok()) throw new Error(`${method} ${caminho}: ${response.status()} ${await response.text()}`);
  const json = (response.status() === 204 ? {} : await response.json()) as { data: T };
  return json.data;
}

/** Das filhas para as mães, que é a ordem que a API aceita. */
async function apagarClassesDeTeste(): Promise<void> {
  const classes = (await api<readonly ClasseDto[]>('GET', '/classes')).filter((c) => c.codigo.startsWith('T71'));
  for (const { id } of [...classes].sort((a, b) => b.codigo.length - a.codigo.length)) {
    await api('DELETE', `/classes/${id}`);
  }
}

async function passarAoModo(modoUso: ModoUso): Promise<void> {
  await modo?.ensure(modoUso);
  await refreshSession(admin, modoUso);
}

const item = (codigo: string, tela: Page = page): Locator => tela.locator(`[role="treeitem"][data-codigo="${codigo}"]`);
const painel = (codigo: string, tela: Page = page): Locator =>
  tela.getByRole('region', { name: new RegExp(`^${codigo.replaceAll('.', '\\.')} —`) });
const janela = (nome: string | RegExp, tela: Page = page): Locator => tela.getByRole('dialog', { name: nome });
const aviso = (texto: string): Locator => page.locator('[data-sonner-toast]').filter({ hasText: texto }).first();

async function semRolagemLateral(): Promise<void> {
  expect(await measureOverflow(page)).toBeNull();
}

/** Contraste nos dois Temas, com o print de cada um. */
async function medir(seletor: string, nome: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  const original = await page.evaluate(() => document.documentElement.className);
  const estilo = await page.addStyleTag({
    content: `nextjs-portal, [data-sonner-toaster] { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => {
      document.documentElement.classList.remove('light', 'dark');
      document.documentElement.classList.add(t);
    }, tema);
    const axe = await new AxeBuilder({ page }).include(seletor).analyze();
    expect(axe.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)), `${nome} ${tema}`).toEqual([]);
    await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `plano-${nome}--${tema}.png`) });
  }
  await page.evaluate((classes) => (document.documentElement.className = classes), original);
  await estilo.evaluate((el) => (el as Element).remove());
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(240_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  admin = await browser.newContext({ viewport: DESKTOP, hasTouch: true });
  admin.setDefaultNavigationTimeout(120_000);
  page = await admin.newPage();
  await loginAsAdmin(page);
  const conexao = await connectApi(admin.request);
  apiUrl = conexao.url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste grava dados e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  const sessao = (await (await admin.request.get('/api/auth/session')).json()) as { user: { accessToken: string } };
  token = sessao.user.accessToken;
  modo = createModeSwitcher(conexao, ORIGINAL_MODE_FILE);
  await modo.restore();
  await passarAoModo(MODO_USO.GED);

  await apagarClassesDeTeste();
  const criar = (codigo: string, nome: string, mae?: ClasseDto) =>
    api<ClasseDto>('POST', '/classes', { codigo, nome, classeMaeId: mae?.id ?? null, departamentoIds: [] });
  const raiz = await criar('T71', 'Teste do plano');
  const meio = await criar('T71.1', 'Segundo nível', raiz);
  await criar('T71.1.1', 'Terceiro nível', meio);
  const inativa = await criar('T71.2', 'Assunto que saiu de uso', raiz);
  await api('PATCH', `/classes/${inativa.id}`, { isActive: false });
});

test.afterAll(async () => {
  try {
    if (token) await apagarClassesDeTeste();
  } finally {
    await desfazerPermissao?.();
    await modo?.restore();
    await comum?.close();
    await admin?.close();
  }
});

test('mouse: expandir, recolher, buscar e editar no painel ao lado', async () => {
  test.setTimeout(150_000);
  await page.goto(PLANO);
  await expect(item('T71.1')).toBeVisible();
  await expect(item('T71.1.1')).toHaveCount(0);
  await page.getByRole('button', { name: 'Expandir T71.1 — Segundo nível' }).click();
  await expect(item('T71.1.1')).toBeVisible();
  await page.getByRole('button', { name: 'Recolher T71 — Teste do plano' }).click();
  await expect(item('T71.1')).toHaveCount(0);
  await expect(item('T71.2')).toHaveCount(0);

  await page.getByRole('textbox', { name: 'Buscar por código ou nome' }).fill('terceiro nivel');
  await expect(page.getByRole('treeitem')).toHaveCount(3);
  await expect(page.getByRole('status').filter({ hasText: '1 Classe encontrada' })).toBeVisible();
  await item('T71.1.1').click();
  const campos = painel('T71.1.1');
  await expect(campos.getByRole('button', { name: 'Salvar' })).toBeInViewport({ ratio: 1 });
  await expect(campos.getByLabel('Nome *')).toHaveValue('Terceiro nível');
  await campos.getByLabel('Nome *').fill('Terceiro nível revisto');
  await campos.getByLabel('Classe mãe').click();
  await page.locator('[popover]:popover-open').getByRole('option', { name: 'T71 — Teste do plano' }).click();
  await campos.getByRole('button', { name: 'Salvar' }).click();
  await expect(aviso('Classe atualizada')).toBeVisible();
  await expect(campos.getByRole('button', { name: 'Salvar' })).toBeFocused();
  // Passou a filha direta da raiz, e a árvore mostra onde ficou.
  await expect(item('T71.1.1')).toHaveAttribute('aria-level', '2');
  await expect(item('T71.1.1')).toHaveAttribute('aria-selected', 'true');
  await expect(item('T71.1.1')).toContainText('Terceiro nível revisto');
  await expect(item('T71.2')).toContainText('Inativa');
  await medir('main', 'ged-1280-edicao');
});

test('teclado: uma parada do Tab, setas, seleção, e volta à árvore depois de remover', async () => {
  await page.goto(PLANO);
  await expect(item('T71')).toBeVisible();
  await page.getByRole('button', { name: 'Recolher tudo' }).focus();
  await page.keyboard.press('Tab');
  await expect(item('010')).toBeFocused();
  await page.keyboard.type('t71');
  await expect(item('T71')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(item('T71')).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(item('T71.1')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(item('T71.1.1')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(painel('T71.1.1')).toBeVisible();
  await expect(item('T71.1.1')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(painel('T71.1.1').getByLabel('Código *')).toBeFocused();

  await painel('T71.1.1').getByRole('button', { name: 'Remover' }).press('Enter');
  await janela('Remover Classe').getByRole('button', { name: 'Remover' }).press('Enter');
  await expect(item('T71.1.1')).toHaveCount(0);
  await expect(item('T71.2')).toBeFocused();
});

test('alterações por salvar: outra Classe, link e recusa da API não as perdem', async () => {
  await page.goto(PLANO);
  await item('T71.2').click();
  const nome = painel('T71.2').getByLabel('Nome *');
  await nome.fill('Nome por salvar');

  await item('T71').click();
  await janela('Descartar alterações?').getByRole('button', { name: 'Continuar editando' }).click();
  await expect(nome).toHaveValue('Nome por salvar');
  await expect(item('T71')).toBeFocused();

  await painel('T71.2').getByRole('link', { name: 'Abrir a Tabela de Temporalidade' }).click();
  await janela('Sair sem salvar?').getByRole('button', { name: 'Continuar editando' }).click();
  await expect(page).toHaveURL(new RegExp(`${PLANO}$`));

  await painel('T71.2').getByLabel('Código *').fill('T71');
  await painel('T71.2').getByRole('button', { name: 'Salvar' }).click();
  await expect(aviso('Já existe uma Classe com este código')).toBeVisible();
  await expect(nome).toHaveValue('Nome por salvar');

  await item('T71').click();
  await janela('Descartar alterações?').getByRole('button', { name: 'Descartar' }).click();
  await expect(painel('T71').getByLabel('Nome *')).toHaveValue('Teste do plano');
  await expect(painel('T71')).toContainText('os prazos ficam nas filhas');
});

test('Nova Classe entra na árvore, dentro da mãe, e já selecionada', async () => {
  await page.goto(PLANO);
  await page.getByRole('button', { name: 'Nova Classe' }).click();
  const nova = janela('Nova Classe');
  await expect(nova).not.toContainText(/Prazo (corrente|intermediário)/);
  await nova.getByLabel('Código *').fill('T71.1.2');
  await nova.getByLabel('Nome *').fill('Criada na tela');
  await nova.getByLabel('Classe mãe').click();
  await page.locator('[popover]:popover-open').getByRole('option', { name: 'T71.1 — Segundo nível' }).click();
  await nova.getByRole('button', { name: 'Salvar' }).click();
  await expect(item('T71.1.2')).toHaveAttribute('aria-selected', 'true');
  await expect(item('T71.1.2')).toBeInViewport();
  await expect(painel('T71.1.2')).toBeVisible();
});

test('celular: a edição ocupa a tela, o rodapé fica à vista e virar o aparelho não perde nada', async () => {
  await page.setViewportSize(CELULAR);
  await page.goto(PLANO);
  await item('T71.2').tap();
  const edicao = janela('T71.2 — Assunto que saiu de uso');
  await expect.poll(() => edicao.locator('[data-dialog-panel]').boundingBox()).toEqual({ x: 0, y: 0, ...CELULAR });
  await expect(edicao.getByRole('button', { name: 'Salvar' })).toBeInViewport({ ratio: 1 });
  await expect(edicao.getByText('Inativa')).toBeVisible();
  await medir('dialog', 'ged-375-edicao');

  await edicao.getByLabel('Nome *').fill('Nome por salvar');
  await page.setViewportSize({ width: 900, height: 420 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(painel('T71.2').getByLabel('Nome *')).toHaveValue('Nome por salvar');
  await page.setViewportSize(CELULAR);
  await expect(edicao.getByLabel('Nome *')).toHaveValue('Nome por salvar');

  await edicao.getByRole('link', { name: 'Abrir a Tabela de Temporalidade' }).tap();
  await janela('Descartar alterações?').getByRole('button', { name: 'Descartar' }).tap();
  await expect(page).toHaveURL(new RegExp(`${TABELA}\\?classe=`), { timeout: 60_000 }); // a primeira visita compila
  await expect(janela('T71.2 — Assunto que saiu de uso')).toContainText('Nenhuma Temporalidade publicada');
  await janela('T71.2 — Assunto que saiu de uso').getByRole('button', { name: 'Fechar' }).tap();
  await expect(page).toHaveURL(new RegExp(`${TABELA}$`));
  await semRolagemLateral();
});

test('plano grande: 780 Classes, cinco níveis e nomes longos continuam usáveis', async () => {
  test.setTimeout(150_000);
  const data = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
  const longo = 'Contratação de serviços continuados com dedicação exclusiva de mão de obra e fornecimento de material';
  const classes: ClasseDto[] = [];
  const crescer = (codigo: string, mae: string | null, nivel: number): void => {
    const filhas = nivel === 1 ? 4 : 5;
    classes.push({
      id: codigo, codigo, nome: `${longo} ${'x'.repeat(nivel * 8)}`, descricao: null, isActive: nivel !== 4,
      classeMaeId: mae, departamentoIds: [], folha: nivel === 5, ...data,
    });
    if (nivel < 5) for (let i = 1; i <= filhas; i += 1) crescer(`${codigo}.${i}`, codigo, nivel + 1);
  };
  crescer('900', null, 1);
  for (let i = 0; classes.length < 780; i += 1) classes.push({ ...(classes[0] as ClasseDto), id: `r${i}`, codigo: `A${i}`, folha: true });
  await page.route(/\/classes$/, (route) =>
    route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { success: true, data: classes } }),
  );

  for (const viewport of [CELULAR, DESKTOP]) {
    await page.setViewportSize(viewport);
    await page.goto(PLANO);
    await expect(item('900')).toBeVisible();
    await page.getByRole('button', { name: 'Expandir tudo' }).click();
    await expect(page.getByRole('treeitem')).toHaveCount(classes.length);
    await semRolagemLateral();

    await item('900').focus();
    const inicio = Date.now();
    for (let i = 0; i < 20; i += 1) await page.keyboard.press('ArrowDown');
    expect(Date.now() - inicio, '20 setas').toBeLessThan(4_000);
    await page.keyboard.press('End');
    const ultima = page.getByRole('treeitem').last();
    await expect(ultima).toBeFocused();
    await expect(ultima).toBeInViewport({ ratio: 0.9 });
    await medir('main', `grande-${viewport.width}`);
  }
  // Com a página no fim, o painel abre à vista.
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Salvar' })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('main').getByRole('region').getByLabel('Código *')).toBeInViewport({ ratio: 1 });
  await medir('main', 'grande-painel');
  await page.unroute(/\/classes$/);
});

test('Tabela: cada Classe com prazos, Destinação, base legal e versão; as mães apontam as filhas', async () => {
  await page.setViewportSize(DESKTOP);
  await page.goto(TABELA);
  const linha = (codigo: string) => page.getByRole('row').filter({ hasText: `${codigo} —` });
  await expect(linha('T71.2')).toContainText('Inativa');
  await expect(linha('T71.2')).toContainText('Sem Temporalidade');
  await expect(linha('T71.1').first()).toContainText('os prazos ficam nas filhas');
  const comPrazos = linha('010.1');
  await expect(comPrazos).toContainText(/\d+ anos?.*a partir da data do documento.*Eliminação.*CONARQ.*v\d+.*desde \d{2}\/\d{2}\/\d{4}/s);

  const [classe] = (await api<readonly ClasseDto[]>('GET', '/classes')).filter((c) => c.codigo === '010.1');
  const versoes = await api<readonly TemporalidadeDto[]>('GET', `/classes/${classe?.id}/temporalidades`);
  await comPrazos.getByRole('button', { name: /^010\.1 —/ }).click();
  const historico = janela(/^010\.1 —/);
  await expect(historico.getByText(/^Versão \d+$/)).toHaveCount(versoes.length);
  await expect(historico.getByText('Vigente', { exact: true })).toHaveCount(1);
  await expect(historico.getByRole('textbox')).toHaveCount(0);
  await medir('dialog', 'historico-1280');

  // A nova versão parte da vigente, por cima do histórico.
  await historico.getByRole('button', { name: 'Editar prazos' }).click();
  const nova = janela('Nova versão da Temporalidade');
  await expect(nova.getByLabel('Prazo corrente')).toHaveValue(String(versoes[0]?.prazoCorrente));
  await expect(nova.getByRole('button', { name: 'Publicar versão' })).toBeDisabled();
  await nova.getByLabel('Base legal').fill('');
  await nova.getByRole('button', { name: 'Publicar versão' }).click();
  await expect(nova.getByText('A base legal é obrigatória na Eliminação')).toBeVisible();
  await page.keyboard.press('Escape');
  await janela('Descartar alterações?').getByRole('button', { name: 'Descartar' }).click();
  await expect(historico.getByRole('button', { name: 'Editar prazos' })).toBeFocused();
  expect(await api<readonly TemporalidadeDto[]>('GET', `/classes/${classe?.id}/temporalidades`)).toEqual(versoes);
});

test('usuário comum: sem a permissão só lê; com ela, edita', async ({ browser }) => {
  test.skip(USUARIO.email === '' || USUARIO.password === '', 'Requer E2E_USER_EMAIL/E2E_USER_PASSWORD no ambiente');
  test.setTimeout(150_000);
  const usuarios = await api<readonly { id: string; email: string }[]>('GET', '/users');
  const usuario = usuarios.find((u) => u.email === USUARIO.email);
  const permissao = (await api<readonly { id: string; nome: string }[]>('GET', '/permissions')).find((p) => p.nome === PERMISSAO);
  if (!usuario || !permissao) throw new Error('Usuário ou permissão não encontrados.');

  comum = await browser.newContext({ viewport: DESKTOP });
  comum.setDefaultNavigationTimeout(120_000);
  const tela = await comum.newPage();
  await loginAs(tela, USUARIO.email, USUARIO.password);
  await tela.goto(PLANO);
  await item('T71.2', tela).click();
  await expect(painel('T71.2', tela)).toContainText('Todos os departamentos');
  await expect(painel('T71.2', tela).getByRole('textbox')).toHaveCount(0);
  await expect(tela.getByRole('button', { name: /^(Nova Classe|Salvar|Remover)$/ })).toHaveCount(0);
  await tela.goto(TABELA);
  await expect(tela.getByRole('row').filter({ hasText: '010.1 —' })).toBeVisible();
  await expect(tela.getByRole('button', { name: /prazos/ })).toHaveCount(0);

  await api('POST', `/users/${usuario.id}/permissions`, { permissaoId: permissao.id });
  desfazerPermissao = () => api('DELETE', `/users/${usuario.id}/permissions/${permissao.id}`);
  await refreshSession(comum, MODO_USO.GED);
  await tela.goto(PLANO);
  await item('T71.2', tela).click();
  await painel('T71.2', tela).getByLabel('Descrição').fill('Escrita por um usuário comum');
  await painel('T71.2', tela).getByRole('button', { name: 'Salvar' }).click();
  await expect(tela.locator('[data-sonner-toast]').filter({ hasText: 'Classe atualizada' })).toBeVisible();
  await tela.goto(TABELA);
  await expect(tela.getByRole('button', { name: /^Definir prazos: T71\.2 —/ })).toBeVisible();
});

test('RED: chama-se Categorias, não fala de prazos, e a Tabela não aparece', async () => {
  await passarAoModo(MODO_USO.RED);
  await page.setViewportSize(DESKTOP);
  await page.goto('/admin/plano-classificacao');
  await expect(page).toHaveURL(new RegExp(`${PLANO}$`));
  await expect(page).toHaveTitle(/^Categorias/);
  await expect(page.getByRole('heading', { name: 'Categorias' })).toBeVisible();
  const menu = page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });
  await expect(menu.getByRole('link', { name: 'Tabela de Temporalidade' })).toHaveCount(0);

  await item('T71').click();
  await expect(painel('T71')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/classe |classes|prazo|temporalidade|\bfases?\b|destina/i);
  await medir('main', 'red-1280-edicao');
  await painel('T71').getByRole('button', { name: 'Remover' }).click();
  await janela('Remover categoria').getByRole('button', { name: 'Remover' }).click();
  await expect(aviso('a categoria tem subcategorias')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto(TABELA);
  await expect(page.getByText('Disponível apenas no modo GED')).toBeVisible();
});
