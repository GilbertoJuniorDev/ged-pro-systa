import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { MODO_USO, type ModoUso } from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { hasAdminCredentials, loginAs, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { refreshSession } from './support/visual-check';
import { measureOverflow } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Empresa e modo de uso, e Sobre, com cliques reais: pelo Super Admin e por outra pessoa
 * (`E2E_USER_EMAIL` e `E2E_USER_PASSWORD`), como administradora e como usuária comum. O teste muda
 * o papel dela e o Modo de uso da instância, e devolve os dois no fim, mesmo com falha. Faz 3 logins.
 */

test.describe.configure({ mode: 'serial' });

const USUARIO = {
  email: process.env['E2E_USER_EMAIL'] ?? '',
  password: process.env['E2E_USER_PASSWORD'] ?? '',
};
const LARGURAS = [375, 768, 1024, 1440] as const;
const ROTAS_TECNICAS = ['/system/version/admin', '/system/resources'] as const;

let admin: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let devolverPapel: (() => Promise<unknown>) | undefined;

async function tokenDe(context: BrowserContext): Promise<string> {
  const sessao = (await (await context.request.get('/api/auth/session')).json()) as { user: { accessToken: string } };
  return sessao.user.accessToken;
}

async function pedir(context: BrowserContext, method: string, rota: string, data?: unknown) {
  return context.request.fetch(apiUrl + rota, {
    method,
    headers: { authorization: `Bearer ${await tokenDe(context)}` },
    ...(data === undefined ? {} : { data }),
  });
}

async function passarAoModo(modoUso: ModoUso): Promise<void> {
  await modo?.ensure(modoUso);
  await refreshSession(admin, modoUso);
}

const servicos = (tela: Page) => tela.getByRole('region', { name: 'Estado dos serviços' });
const razaoSocial = () => page.getByRole('textbox', { name: 'Razão Social *' });
const cartaoDoModo = (nome: string) => page.getByRole('listitem', { name: new RegExp(`^${nome}: `) });

/** Contraste e largura da tela como está, nas quatro larguras e nos dois Temas, com os prints. */
async function medir(tela: Page, nome: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await tela.addStyleTag({
    content: `nextjs-portal, [data-sonner-toaster] { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  for (const width of LARGURAS) {
    await tela.setViewportSize({ width, height: 1400 });
    for (const theme of THEME_MODES) {
      await tela.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      const caso = `empresa-sobre-${nome}--${width}--${theme}`;
      expect(await measureOverflow(tela), caso).toBeNull();
      const axe = await new AxeBuilder({ page: tela }).withRules(['color-contrast']).analyze();
      expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
      await tela.screenshot({ path: path.join(VISUAL_OUT_DIR, `${caso}.png`) });
    }
  }
  await tela.setViewportSize({ width: 1280, height: 800 });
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
  modo = createModeSwitcher(conexao, ORIGINAL_MODE_FILE);
  await modo.restore();
});

test.afterAll(async () => {
  try {
    await devolverPapel?.();
  } finally {
    await modo?.restore();
    await admin?.close();
  }
});

test('o endereço antigo leva ao Sobre, onde o Super Admin vê o estado dos serviços', async () => {
  test.setTimeout(120_000);
  await page.goto('/admin/sobre');

  await expect(page).toHaveURL(/\/sobre$/);
  expect(new URL(page.url()).pathname).toBe('/sobre');
  await expect(servicos(page).getByText('Online', { exact: true })).toHaveCount(3); // API, banco e Redis
  await expect(servicos(page)).toContainText('PostgreSQL');
  await expect(servicos(page)).toContainText('núcleos');
  await expect(page.getByText(/gedpro\.com\.br|suporte/i)).toHaveCount(0);
});

test('administrador e usuário comum não recebem dados de serviço nem de ambiente', async ({ browser }) => {
  test.skip(USUARIO.email === '', 'Requer E2E_USER_EMAIL/E2E_USER_PASSWORD no ambiente');
  test.setTimeout(240_000);
  const lista = (await (await pedir(admin, 'GET', '/users')).json()) as {
    data: readonly { id: string; email: string; role: string }[];
  };
  const usuario = lista.data.find((u) => u.email === USUARIO.email);
  if (!usuario) throw new Error('Usuário não encontrado.');
  const mudarPapel = async (role: string) => {
    const resposta = await pedir(admin, 'PATCH', `/users/${usuario.id}`, { role });
    if (!resposta.ok()) throw new Error(`Papel ${role}: ${resposta.status()} ${await resposta.text()}`);
  };
  devolverPapel = () => mudarPapel(usuario.role);

  for (const role of ['ADMIN', 'VIEWER']) {
    await mudarPapel(role);
    const outro = await (browser as Browser).newContext({ viewport: { width: 1280, height: 800 } });
    outro.setDefaultNavigationTimeout(120_000);
    const tela = await outro.newPage();
    const pedidos: string[] = [];
    tela.on('request', (pedido) => pedidos.push(new URL(pedido.url()).pathname));
    await loginAs(tela, USUARIO.email, USUARIO.password);

    await tela.goto('/admin/sobre');
    // Quem não abria a tela antiga continua sem abrir; o administrador chega ao Sobre.
    await expect.poll(() => new URL(tela.url()).pathname, role).toBe(role === 'ADMIN' ? '/sobre' : '/');
    await tela.goto('/sobre');
    await expect(tela.getByText('0.0.1')).toBeVisible();
    await expect(servicos(tela)).toHaveCount(0);
    expect(pedidos.filter((rota) => ROTAS_TECNICAS.some((tecnica) => rota === tecnica)), role).toEqual([]);
    await medir(tela, `sobre-${role.toLowerCase()}`);

    for (const rota of ROTAS_TECNICAS) expect((await pedir(outro, 'GET', rota)).status(), `${role} ${rota}`).toBe(403);
    const versao = (await (await pedir(outro, 'GET', '/system/version')).json()) as { data: object };
    expect(Object.keys(versao.data).sort(), role).toEqual(['appName', 'version']);
    await outro.close();
  }
});

test('trocar de aba com dados digitados pergunta antes, e o que se digitou não se perde', async () => {
  test.setTimeout(120_000);
  await page.goto('/admin/empresa');
  const original = await razaoSocial().inputValue();
  await razaoSocial().fill(`${original} rascunho`);
  await page.getByRole('tab', { name: 'Modo de uso' }).click();

  const aviso = page.getByRole('dialog', { name: 'Sair sem salvar?' });
  await aviso.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(razaoSocial()).toHaveValue(`${original} rascunho`);

  await page.getByRole('tab', { name: 'Modo de uso' }).click();
  await aviso.getByRole('button', { name: 'Sair sem salvar' }).click();
  await expect(page).toHaveURL(/aba=modo-uso$/);
  await expect(page.getByText('Modo atual')).toBeVisible();

  await page.getByRole('tab', { name: 'Dados da empresa' }).click();
  await expect(razaoSocial()).toHaveValue(original);
});

test('salvar os dados da empresa mantém o que foi salvo e deixa de perguntar ao sair', async () => {
  test.setTimeout(120_000);
  await page.goto('/admin/empresa');
  const original = await razaoSocial().inputValue();
  const salvar = async (valor: string) => {
    await razaoSocial().fill(valor);
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.getByText('Empresa salva com sucesso!').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Salvar alterações' })).toBeEnabled();
    await expect(razaoSocial()).toHaveValue(valor);
  };
  try {
    await salvar(`${original} (e2e)`);
  } finally {
    await salvar(original);
  }
  await page.getByRole('tab', { name: 'Modo de uso' }).click();
  await expect(page).toHaveURL(/aba=modo-uso$/);
});

test('no RED, o aviso vem antes da troca; depois dela o GED é o atual e não há volta na tela', async () => {
  test.setTimeout(240_000);
  await passarAoModo(MODO_USO.RED);
  await page.goto('/admin/empresa?aba=modo-uso');
  await expect(cartaoDoModo('RED')).toContainText('Modo atual');
  await expect(page.getByRole('region', { name: 'O que muda ao trocar para GED' })).toBeVisible();

  const trocar = page.getByRole('button', { name: 'Trocar para GED' });
  await trocar.click();
  const janela = page.getByRole('dialog', { name: 'Trocar o Modo de uso para GED?' });
  await expect(janela).toContainText('não pode ser feita por esta tela');
  await medir(page, 'troca');
  await janela.getByRole('button', { name: 'Cancelar' }).click();
  await expect(janela).toBeHidden();
  await expect(cartaoDoModo('RED')).toContainText('Modo atual');

  await trocar.click();
  await janela.getByRole('button', { name: 'Confirmar troca para GED' }).click();
  await expect(janela).toBeHidden();
  await expect(cartaoDoModo('GED')).toContainText('Modo atual');
  await expect(cartaoDoModo('RED')).not.toContainText('Modo atual');
  await expect(page.getByText(/A troca de GED para RED não pode ser feita por esta tela/)).toBeVisible();
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Departamento ativo' })).toContainText('Modo GED');
});
