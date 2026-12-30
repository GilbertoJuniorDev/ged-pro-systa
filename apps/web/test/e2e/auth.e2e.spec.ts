import { expect, test, type Page } from '@playwright/test';

import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  hasAdminCredentials,
  loginAsAdmin,
  MISSING_CREDENTIALS_REASON,
} from './support/login';

/**
 * Entrada e saída do sistema, com o administrador do seed. A aparência destas telas fica em
 * `login.e2e.spec.ts`. Faz 4 logins (a API aceita 5 por minuto).
 *
 * `data-testid` da página /login, usados por todos os e2e: `email`, `password` e `submit`.
 */

const RECUSA = 'Credenciais inválidas. Verifique seu e-mail e senha.';

async function enviar(page: Page, email: string, senha: string): Promise<void> {
  await page.getByTestId('email').fill(email);
  await page.getByTestId('password').fill(senha);
  await page.getByTestId('submit').click();
}

test.beforeEach(({ page }) => {
  test.setTimeout(120_000); // a primeira visita compila a rota no servidor de desenvolvimento
  page.setDefaultTimeout(30_000);
});

test('entra, continua dentro ao recarregar e, ao sair, volta a exigir login', async ({ page }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  await loginAsAdmin(page); // passa pela seleção de departamento, se houver mais de um
  await expect(page).toHaveURL('/');

  await page.reload();
  await expect(page).toHaveURL('/');
  const conta = page.locator('aside:visible').getByRole('button', { name: ADMIN_EMAIL });
  await expect(conta).toBeVisible();

  // Quem já entrou não vê o login de novo.
  await page.goto('/login');
  await expect(page).toHaveURL('/');

  await conta.click();
  await page.getByRole('menuitem', { name: 'Sair' }).click();
  await expect(page).toHaveURL('/login');
  await page.goto('/');
  await expect(page).toHaveURL('/login');
});

test('uma resposta que só chega depois do "Sair" não traz a sessão de volta', async ({ page, context }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  await loginAsAdmin(page);
  // No Portal, que não leva ninguém ao login: uma tela do sistema navegaria ao ouvir o "Sair" e largaria o
  // pedido antes de a resposta chegar.
  const outraAba = await context.newPage();
  await outraAba.goto('/portal');
  await outraAba.waitForLoadState('networkidle');

  // O servidor responde antes da saída; o navegador só recebe depois.
  const respondida = Promise.withResolvers<void>();
  const saiu = Promise.withResolvers<void>();
  await outraAba.route('**/api/auth/session', async (rota) => {
    const response = await rota.fetch();
    respondida.resolve();
    await saiu.promise;
    await rota.fulfill({ response });
  }, { times: 1 });
  const chegou = outraAba.evaluate(() => fetch('/api/auth/session').then((resposta) => resposta.json()));
  await respondida.promise;

  await page.locator('aside:visible').getByRole('button', { name: ADMIN_EMAIL }).click();
  await page.getByRole('menuitem', { name: 'Sair' }).click();
  await expect(page).toHaveURL('/login');
  saiu.resolve();
  expect(await chegou).toHaveProperty('user.email', ADMIN_EMAIL);

  await page.goto('/');
  await expect(page).toHaveURL('/login');
  await outraAba.goto('/documents');
  await expect(outraAba).toHaveURL('/login');
});

test('recusa com a mesma mensagem a senha errada e a conta que não existe', async ({ page }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  for (const email of [ADMIN_EMAIL, 'ninguem@exemplo.invalid']) {
    await page.goto('/login');
    await enviar(page, email, `${ADMIN_PASSWORD}-errada`);

    await expect(page.getByText(RECUSA)).toBeVisible();
    await expect(page).toHaveURL('/login');
  }
});

test('sem login, o Dashboard leva à tela de entrada', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveURL('/login');
});

test('e-mail inválido é apontado no campo, sem chamar a API', async ({ page }) => {
  const tentativas: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/auth/callback')) tentativas.push(r.url());
  });
  await page.goto('/login');
  await enviar(page, 'nao-e-um-email', 'Senha@12345');

  await expect(page.getByTestId('email')).toHaveAccessibleDescription('E-mail inválido');
  await expect(page.getByTestId('email')).toBeFocused();
  expect(tentativas).toEqual([]);
});
