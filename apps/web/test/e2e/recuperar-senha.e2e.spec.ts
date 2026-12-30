import { expect, test, type BrowserContext, type Page, type Request } from '@playwright/test';
import type { UserDto } from '@ged/types';

import { chamarApi, pedirPelaSessao } from './support/api';
import { pessoaCom, recuperacaoRecebida } from './support/convite';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';

/**
 * Do pedido de recuperação ao login com a senha nova, com cliques reais e o e-mail recebido no Mailhog.
 * Usa uma pessoa só dela, sem perfil nenhum, que fica desativada no fim. Faz 2 logins.
 */

test.describe.configure({ mode: 'serial' });

const EMAIL = 'e2e-senha@ged.local';
const SENHA_NOVA = 'Senha-Nova-e2e-2026';

let admin: BrowserContext;
let dela: BrowserContext;
let tela: Page;
let apiUrl = '';
let link = '';
const pedidos: Request[] = [];

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });
const aviso = (texto: string | RegExp) => tela.locator('[data-sonner-toast]').filter({ hasText: texto }).first();
const codigo = () => link.split('token=')[1] ?? '';

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(240_000);
  admin = await browser.newContext();
  await loginAsAdmin(await admin.newPage());
  apiUrl = (await connectApi(admin.request)).url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste grava dados e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  await pessoaCom(admin.request, apiUrl, comoAdmin, { email: EMAIL, password: 'Senha-Antiga-e2e-2026', nome: 'Lia' }, {
    perfilEmpresaId: null, departamentos: [],
  });
  dela = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  tela = await dela.newPage();
  tela.on('request', (pedido) => pedidos.push(pedido));
});

test.afterAll(async () => {
  if (apiUrl) {
    const pessoa = (await comoAdmin<readonly UserDto[]>('GET', '/users')).find(({ email }) => email === EMAIL);
    if (pessoa) await comoAdmin('PATCH', `/users/${pessoa.id}/status`, { isActive: false });
  }
  await dela?.close();
  await admin?.close();
});

test('pede a recuperação, com o e-mail em maiúsculas, e recebe o link', async () => {
  const { total: antes } = await recuperacaoRecebida(admin.request, EMAIL);
  await tela.goto('/login');
  await tela.getByRole('button', { name: 'Esqueceu a senha?' }).click();
  await tela.getByLabel('E-mail cadastrado').fill(EMAIL.toUpperCase());
  await tela.getByRole('button', { name: 'Enviar link de recuperação' }).click();
  await expect(tela.getByText(/você receberá as instruções em breve/)).toBeVisible();

  await expect.poll(async () => (await recuperacaoRecebida(admin.request, EMAIL)).total).toBe(antes + 1);
  link = (await recuperacaoRecebida(admin.request, EMAIL)).link ?? '';
  expect(codigo()).toMatch(/^[0-9a-f]{64}$/);
});

test('o link de uma versão anterior abre a mesma tela', async () => {
  await tela.goto(link.replace('#', '?'));
  await expect(tela.getByLabel('Nova senha', { exact: true })).toBeVisible();
  await expect(tela).toHaveURL(/\/reset-password$/);
});

test('cria a senha, sem que o código saia do corpo do pedido, e entra com ela', async () => {
  pedidos.length = 0;
  await tela.goto('about:blank'); // só o que vem depois do `#` mudaria
  await tela.goto(link);
  await tela.getByLabel('Nova senha', { exact: true }).fill(SENHA_NOVA);
  await expect(tela).toHaveURL(/\/reset-password$/);
  await tela.getByLabel('Confirmar nova senha').fill(SENHA_NOVA);
  await tela.getByRole('button', { name: 'Redefinir senha' }).click();
  await expect(aviso('Senha redefinida com sucesso')).toBeVisible();
  await expect(tela).toHaveURL(/\/login$/);

  const comCodigo: string[] = [];
  for (const pedido of pedidos) {
    // O endereço da navegação traz o `#`, que o navegador não envia.
    const [endereco = ''] = pedido.url().split('#');
    expect(endereco + JSON.stringify(await pedido.allHeaders())).not.toContain(codigo());
    if (pedido.postData()?.includes(codigo())) comCodigo.push(`${pedido.method()} ${new URL(endereco).pathname}`);
  }
  expect(comCodigo).toEqual(['POST /auth/reset-password']);

  await tela.getByTestId('email').fill(EMAIL.toUpperCase());
  await tela.getByTestId('password').fill(SENHA_NOVA);
  await tela.getByTestId('submit').click();
  await expect(tela).not.toHaveURL(/\/login$/, { timeout: 30_000 });
});

test('o link vale uma vez só', async () => {
  const outra = await chamarApi(admin.request, `${apiUrl}/auth/reset-password`, {
    method: 'POST', data: { token: codigo(), newPassword: 'Outra-Senha-2026' },
  });
  expect(outra.status()).toBe(400);
});
