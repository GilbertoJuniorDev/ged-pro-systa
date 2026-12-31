import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page, type Request } from '@playwright/test';
import type { UserDto } from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { chamarApi, pedirPelaSessao } from './support/api';
import { conviteRecebido } from './support/convite';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { measureOverflow, waitForSettledLayout } from './support/visual-layout';
import { VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Do cadastro ao primeiro login, com cliques reais e o e-mail recebido no Mailhog. Cadastra uma pessoa,
 * que tem um e-mail novo a cada execução e fica desativada no fim. Faz 2 logins, e 1 recusado.
 */

test.describe.configure({ mode: 'serial' });

const DEPARTAMENTO = process.env['E2E_DEPARTMENT'] ?? '';
const SENHA = 'Convite-e2e-2026';
const EMAIL = `e2e-convite-${Date.now()}@ged.local`;

let admin: BrowserContext;
let page: Page;
let dela: BrowserContext;
let tela: Page;
let apiUrl = '';
const codigos: string[] = [];
const pedidos: Request[] = [];

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });

const linha = () => page.getByRole('table', { name: 'Usuários do sistema' }).getByRole('row').filter({ hasText: EMAIL });
const aviso = (onde: Page, texto: string | RegExp) => onde.locator('[data-sonner-toast]').filter({ hasText: texto }).first();

/** O link do último e-mail, guardando o código para ver por onde ele passa. */
async function linkRecebido(total: number): Promise<string> {
  const recebido = await conviteRecebido(admin.request, EMAIL);
  expect(recebido.total).toBe(total);
  codigos.push(recebido.link.split('codigo=')[1] ?? '');
  return recebido.link;
}

/** Contraste e largura, nas quatro larguras e nos dois Temas, com os prints. */
async function medir(onde: Page, nome: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  const estilo = await onde.addStyleTag({
    content: `nextjs-portal, [data-sonner-toaster] { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  for (const width of [375, 768, 1024, 1440]) {
    await onde.setViewportSize({ width, height: 1000 });
    for (const theme of THEME_MODES) {
      await onde.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      await waitForSettledLayout(onde);
      const caso = `convite-${nome}--${width}--${theme}`;
      expect(await measureOverflow(onde), caso).toBeNull();
      const axe = await new AxeBuilder({ page: onde }).withRules(['color-contrast', 'label', 'button-name', 'link-name']).analyze();
      expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
      await onde.screenshot({ path: path.join(VISUAL_OUT_DIR, `${caso}.png`), fullPage: true });
    }
  }
  await estilo.evaluate((no) => (no as Element).remove()); // os avisos voltam a aparecer
  await onde.setViewportSize({ width: 1280, height: 800 });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.skip(DEPARTAMENTO === '', 'Requer E2E_DEPARTMENT no ambiente');
  test.setTimeout(240_000);
  admin = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  admin.setDefaultNavigationTimeout(120_000);
  page = await admin.newPage();
  await loginAsAdmin(page);
  apiUrl = (await connectApi(admin.request)).url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste grava dados e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  dela = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  dela.setDefaultNavigationTimeout(120_000);
  tela = await dela.newPage();
  tela.on('request', (pedido) => pedidos.push(pedido));
});

test.afterAll(async () => {
  if (apiUrl) {
    const criada = (await comoAdmin<readonly UserDto[]>('GET', '/users')).find(({ email }) => email === EMAIL);
    if (criada) await comoAdmin('PATCH', `/users/${criada.id}/status`, { isActive: false });
  }
  await dela?.close();
  await admin?.close();
});

test('cadastra sem pedir senha e a pessoa fica com o Convite pendente', async () => {
  test.setTimeout(240_000);
  await page.goto('/admin/users/new');
  await expect(page.getByLabel(/senha/i)).toHaveCount(0);
  await page.getByLabel('Nome', { exact: true }).fill('Iara');
  await page.getByLabel('Sobrenome').fill('de Teste');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByRole('button', { name: DEPARTAMENTO, exact: true }).click();
  await page.getByRole('option', { name: 'Consulta', exact: true }).click();
  await medir(page, 'cadastro');
  await page.getByRole('button', { name: 'Criar Usuário' }).click();

  await expect(aviso(page, `O Convite foi enviado para ${EMAIL}`)).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await expect(linha()).toContainText('Convite pendente');
  await expect(linha()).toContainText(/Vence em \d{2}\/\d{2}\/\d{4}/);
  await expect(linha()).toContainText('Ainda não entrou');
  await expect(linha()).toContainText(`${DEPARTAMENTO}: Consulta`);
  await medir(page, 'lista');
});

test('antes de aceitar, a pessoa não entra', async () => {
  await tela.goto('/login');
  await tela.getByTestId('email').fill(EMAIL);
  await tela.getByTestId('password').fill(SENHA);
  await tela.getByTestId('submit').click();

  await expect(aviso(tela, 'Credenciais inválidas')).toBeVisible();
  await expect(tela).toHaveURL(/\/login$/);
});

test('reenviar cria outro link, e o anterior deixa de valer', async () => {
  test.setTimeout(240_000);
  const anterior = await linkRecebido(1);
  await linha().getByRole('button', { name: /^Ações de/ }).click();
  await page.getByRole('menuitem', { name: 'Reenviar Convite', exact: true }).click();
  await expect(aviso(page, 'O link anterior deixou de valer')).toBeVisible();

  await tela.goto(anterior);
  await expect(tela.getByRole('heading', { name: 'Este Convite não vale' })).toBeVisible();
  await expect(tela.getByText(/Peça outro Convite a quem cuida dos usuários/)).toBeVisible();
  await expect(tela.locator('body')).not.toContainText(/Iara|e2e-convite/);
  await medir(tela, 'nao-vale');
});

test('aceita o Convite, cria a senha e entra', async () => {
  test.setTimeout(240_000);
  const link = await linkRecebido(2);
  await tela.goto('about:blank'); // só o que vem depois do `#` mudaria
  await tela.goto(link);
  await expect(tela.getByLabel('Nova senha', { exact: true })).toBeVisible();
  await expect(tela).toHaveURL(/\/convite$/);
  await medir(tela, 'aceitar');

  await tela.getByLabel('Nova senha', { exact: true }).fill(SENHA);
  await tela.getByLabel('Confirmar nova senha').fill(SENHA);
  await tela.getByRole('button', { name: 'Criar senha' }).click();
  await expect(tela).toHaveURL(/\/login$/);
  await expect(aviso(tela, 'Senha criada')).toBeVisible();

  await tela.getByTestId('email').fill(EMAIL);
  await tela.getByTestId('password').fill(SENHA);
  await tela.getByTestId('submit').click();
  // Um departamento só: entra direto nele.
  await expect(tela.getByRole('region', { name: 'Departamento ativo' })).toContainText(DEPARTAMENTO, { timeout: 60_000 });
});

test('o código só passou pelo corpo dos dois pedidos do Convite', async () => {
  const comCodigo: string[] = [];
  for (const pedido of pedidos) {
    const cabecalhos = JSON.stringify(await pedido.allHeaders());
    // O endereço da navegação traz o `#`, que o navegador não envia.
    const [endereco = ''] = pedido.url().split('#');
    for (const codigo of codigos) {
      expect(endereco + cabecalhos).not.toContain(codigo);
      if (pedido.postData()?.includes(codigo)) comCodigo.push(`${pedido.method()} ${new URL(endereco).pathname}`);
    }
  }
  expect([...new Set(comCodigo)].sort()).toEqual(['POST /convites/aceitar', 'POST /convites/verificar']);
});

test('depois do primeiro login, o link já foi usado e a lista mostra o último acesso', async () => {
  test.setTimeout(240_000);
  const { link } = await conviteRecebido(admin.request, EMAIL);
  // Com a pessoa conectada neste navegador, o link abre do mesmo jeito.
  await tela.goto(link);
  await expect(tela.getByRole('heading', { name: 'Este Convite já foi usado' })).toBeVisible();
  await medir(tela, 'usado');
  const outra = await chamarApi(admin.request, `${apiUrl}/convites/aceitar`, {
    method: 'POST', data: { codigo: codigos.at(-1), senha: 'Outra-Senha-2026' },
  });
  expect(outra.status()).toBe(400);

  await page.goto('/admin/users');
  await expect(linha()).toContainText('Ativo');
  await expect(linha()).toContainText(new Date().toLocaleDateString('pt-BR', { dateStyle: 'short' }));
  await expect(linha()).not.toContainText('Convite pendente');
  await linha().getByRole('button', { name: /^Ações de/ }).click();
  await expect(page.getByRole('menuitem', { name: 'Reenviar Convite' })).toHaveCount(0);
});
