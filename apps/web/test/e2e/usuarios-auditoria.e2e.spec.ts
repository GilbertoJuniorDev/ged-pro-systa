import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { MODO_USO, type ModoUso } from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { refreshSession } from './support/visual-check';
import { measureOverflow } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Usuários e Auditoria com cliques reais, pelo Super Admin. O teste muda o próprio nome, uma
 * permissão de outro usuário (`E2E_USER_EMAIL`) e o Modo de uso, e devolve os três no fim, mesmo
 * com falha. Ficam só os registros de Auditoria desses atos. Faz um login.
 */

test.describe.configure({ mode: 'serial' });

const OUTRO_EMAIL = process.env['E2E_USER_EMAIL'] ?? '';
const CODIGO = /\b[A-Z]+_[A-Z_]+\b|\b[a-z_]+\.[a-z_]+ed\b|AlertTriangle|FileText/;

interface Usuario {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: string;
  readonly departamentoIds: readonly string[];
}

let context: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let eu: Usuario;
let outro: Usuario;
const desfazer: (() => Promise<unknown>)[] = [];

async function pedir<T>(method: string, rota: string, data?: unknown): Promise<T> {
  const sessao = (await (await context.request.get('/api/auth/session')).json()) as { user: { accessToken: string } };
  const resposta = await context.request.fetch(apiUrl + rota, {
    method,
    headers: { authorization: `Bearer ${sessao.user.accessToken}` },
    ...(data === undefined ? {} : { data }),
  });
  if (!resposta.ok()) throw new Error(`${method} ${rota}: ${resposta.status()} ${await resposta.text()}`);
  return resposta.status() === 204 ? (undefined as T) : ((await resposta.json()) as { data: T }).data;
}

const permissoesDe = async (id: string) =>
  (await pedir<readonly { permissaoId: string }[]>('GET', `/users/${id}/permissions`)).map((p) => p.permissaoId).sort();

async function passarAoModo(modoUso: ModoUso): Promise<void> {
  await modo?.ensure(modoUso);
  await refreshSession(context, modoUso);
}

const linhaDe = (nome: string) =>
  page.getByRole('table', { name: 'Usuários do sistema' }).getByRole('row').filter({ hasText: nome });

/** Na barra lateral completa, o botão traz o nome e o e-mail. */
const menuDoNome = () => page.getByRole('button', { name: eu.email }).filter({ visible: true });

async function acaoDe(nome: string, acao: string): Promise<void> {
  await linhaDe(nome).getByRole('button', { name: `Ações de ${nome}`, exact: true }).click();
  await page.getByRole('menuitem', { name: acao, exact: true }).click();
}

/** Contraste e largura como está, nas quatro larguras e nos dois Temas, com os prints. */
async function medir(nome: string, corpo?: Locator): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await page.addStyleTag({
    content: `nextjs-portal, [data-sonner-toaster] { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const theme of THEME_MODES) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      const caso = `usuarios-auditoria-${nome}--${width}--${theme}`;
      expect(await measureOverflow(page), caso).toBeNull();
      if (corpo) expect(await corpo.evaluate((el) => el.scrollWidth - el.clientWidth), caso).toBeLessThanOrEqual(1);
      const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `${caso}.png`) });
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.skip(OUTRO_EMAIL === '', 'Requer E2E_USER_EMAIL no ambiente');
  test.setTimeout(240_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultNavigationTimeout(120_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  const conexao = await connectApi(context.request);
  apiUrl = conexao.url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste grava dados e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  modo = createModeSwitcher(conexao, ORIGINAL_MODE_FILE);
  await modo.restore();

  const usuarios = await pedir<readonly Usuario[]>('GET', '/users');
  const achar = (email: string | undefined) => {
    const usuario = usuarios.find((u) => u.email === email);
    if (!usuario) throw new Error(`Usuário ${email} não encontrado.`);
    return usuario;
  };
  eu = achar(process.env['SEED_ADMIN_EMAIL']);
  outro = achar(OUTRO_EMAIL);
});

test.afterAll(async () => {
  try {
    for (const volta of desfazer.reverse()) await volta();
  } finally {
    await modo?.restore();
    await context?.close();
  }
});

for (const modoUso of [MODO_USO.RED, MODO_USO.GED]) {
  test(`${modoUso}: o cadastro mostra ícones e permissões com nomes legíveis`, async () => {
    test.setTimeout(240_000);
    await passarAoModo(modoUso);
    await page.goto('/admin/users/new');
    const documentos = page.getByRole('group', { name: 'Documentos' });
    await expect(documentos.locator('svg').first()).toBeVisible();
    const protocolar = documentos.getByRole('checkbox', { name: /^Protocolar documentos/ });
    await protocolar.click();
    await expect(protocolar).toBeChecked();
    await documentos.getByRole('checkbox', { name: 'Todos' }).click();
    await expect(documentos.getByRole('checkbox', { checked: false })).toHaveCount(0);

    await expect(page.locator('main')).not.toContainText(CODIGO);
    if (modoUso === MODO_USO.RED) {
      await expect(page.locator('main')).not.toContainText(/Temporalidade|Plano de Classificação/);
      await expect(documentos.getByText('Gerenciar categorias')).toBeVisible();
    } else {
      await expect(documentos.getByText('Gerenciar Plano de Classificação')).toBeVisible();
    }
    await documentos.scrollIntoViewIfNeeded();
    await medir(`cadastro-${modoUso.toLowerCase()}`);
  });
}

test('a janela de permissões grava cada clique e volta ao que era', async () => {
  test.setTimeout(240_000);
  const antes = await permissoesDe(outro.id);
  desfazer.push(async () => {
    const agora = await permissoesDe(outro.id);
    for (const id of agora.filter((p) => !antes.includes(p))) await pedir('DELETE', `/users/${outro.id}/permissions/${id}`);
    for (const permissaoId of antes.filter((p) => !agora.includes(p))) {
      await pedir('POST', `/users/${outro.id}/permissions`, { permissaoId });
    }
  });
  await page.goto('/admin/users');
  await acaoDe(outro.name, 'Gerenciar permissões');
  const janela = page.getByRole('dialog', { name: 'Permissões' });
  const caixa = janela.getByRole('checkbox', { name: /^Ver configurações/ });
  const marcada = await caixa.isChecked();

  await caixa.click();
  await expect(caixa).toBeChecked({ checked: !marcada });
  await expect(caixa).toBeEnabled();
  await caixa.click();
  await expect(caixa).toBeChecked({ checked: marcada });
  await expect(caixa).toBeEnabled();
  expect(await permissoesDe(outro.id)).toEqual(antes);

  await expect(janela).not.toContainText(CODIGO);
  await medir('permissoes', janela.locator('[data-dialog-body]'));
  await page.keyboard.press('Escape');
});

test('a lista reconhece quem entrou, que muda o próprio nome mas não se desativa nem se exclui', async () => {
  test.setTimeout(120_000);
  desfazer.push(() => pedir('PATCH', `/users/${eu.id}`, { name: eu.name }));
  await page.goto('/admin/users');
  await expect(linhaDe('(você)')).toContainText(eu.email);
  await linhaDe('(você)').getByRole('button', { name: /^Ações de / }).click();
  for (const acao of ['Desativar usuário', 'Excluir usuário']) {
    await expect(page.getByRole('menuitem', { name: acao })).toHaveAttribute('aria-disabled', 'true');
  }

  const novo = `${eu.name} E2E`;
  await page.getByRole('menuitem', { name: 'Editar usuário' }).click();
  const janela = page.getByRole('dialog', { name: 'Editar Usuário' });
  await janela.getByLabel('Nome completo').fill(novo);
  await janela.getByRole('button', { name: 'Salvar' }).click();
  await expect(janela).toHaveCount(0);
  await expect(menuDoNome()).toContainText(novo);

  // De volta pela tela de detalhe, que também precisa aceitar o próprio usuário.
  await page.goto(`/admin/users/${eu.id}`);
  await page.getByRole('button', { name: 'Credenciais' }).click();
  await expect(page.getByRole('button', { name: 'Desativar' })).toBeDisabled();
  await page.getByLabel('Nome').fill(eu.name);
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('heading', { level: 1, name: eu.name, exact: true })).toBeVisible();
  await expect(menuDoNome()).toContainText(eu.name);
  await expect(menuDoNome()).not.toContainText(novo);
});

test('a lista mostra os departamentos, com os demais a pedido', async () => {
  test.setTimeout(240_000);
  const departamentos = await pedir<readonly { id: string; nome: string }[]>('GET', '/departments');
  await page.goto('/admin/users');
  for (const { nome } of departamentos.filter(({ id }) => outro.departamentoIds.includes(id))) {
    await expect(linhaDe(outro.name)).toContainText(nome);
  }
  await expect(linhaDe('(você)')).toContainText('Todos');

  // Um usuário com muitos departamentos, um deles inativo e de nome longo: só na resposta.
  const muitos = Array.from({ length: 6 }, (_, i) => ({
    ...departamentos[0], id: `d${i}`, isActive: i !== 0, nome: i === 0 ? `Almoxarifado ${'central'.repeat(6)}` : `Setor ${i}`,
  }));
  const headers = { 'access-control-allow-origin': '*' };
  await page.route(/:\d+\/departments$/, (route) =>
    route.request().method() === 'GET' ? route.fulfill({ headers, json: { success: true, data: muitos } }) : route.fallback(),
  );
  await page.route(/:\d+\/users$/, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          headers,
          json: { success: true, data: [eu, { ...outro, isActive: true, departamentoIds: muitos.map(({ id }) => id) }] },
        })
      : route.fallback(),
  );
  await page.goto('/admin/users');
  await expect(linhaDe(outro.name)).toContainText('(inativo)');
  await expect(linhaDe(outro.name)).not.toContainText('Setor 5');
  await linhaDe(outro.name).getByRole('button', { name: `Mais 3 departamentos de ${outro.name}` }).click();
  await expect(linhaDe(outro.name)).toContainText('Setor 5');
  await medir('departamentos');
  await page.unroute(/:\d+\/departments$/);
  await page.unroute(/:\d+\/users$/);
});

test('a Auditoria mostra em português o que acabou de ser feito, e o que mudou numa janela', async () => {
  test.setTimeout(240_000);
  await page.goto('/admin/audit-logs');
  const registros = page.getByRole('table', { name: 'Registros de auditoria' });
  await expect(registros.getByRole('button').first()).toBeVisible();
  for (const linha of await registros.locator('tbody').getByRole('row').all()) {
    await expect(linha.getByRole('cell').nth(1)).not.toHaveText(CODIGO);
  }

  // O último registro de mudança de nome é o da volta: do nome de teste para o original.
  await registros.getByRole('row').filter({ hasText: 'Alterou usuário' }).first().getByText('Alterou usuário', { exact: true }).last().click();
  const janela = page.getByRole('dialog', { name: 'Detalhes do registro' });
  const mudanca = janela.getByRole('table', { name: 'Alterações' }).locator('tbody').getByRole('row');
  await expect(mudanca).toHaveCount(1);
  await expect(mudanca.getByRole('cell')).toHaveText([/Nome$/, new RegExp(`${eu.name} E2E$`), new RegExp(`${eu.name}$`)]);
  await expect(janela.getByRole('region', { name: 'Sem alteração' })).toContainText('Super Admin');
  await medir('registro', janela.locator('[data-dialog-body]'));
  await page.keyboard.press('Escape');

  await page.getByLabel('Código da ação').fill('REVOKE_PERMISSION');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(registros.locator('tbody').getByRole('row').first()).toContainText('Retirou permissão de usuário');
  await expect(registros.getByRole('row').filter({ hasText: 'Entrou no sistema' })).toHaveCount(0);
});
