import { expect, type Page } from '@playwright/test';

/**
 * Login compartilhado dos e2e. Usa os `data-testid` que `auth.e2e.spec.ts` documenta como
 * contrato da página /login. Credenciais vêm do seed (SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD).
 */

export const ADMIN_EMAIL = process.env['SEED_ADMIN_EMAIL'] ?? '';
export const ADMIN_PASSWORD = process.env['SEED_ADMIN_PASSWORD'] ?? '';

export const hasAdminCredentials = ADMIN_EMAIL !== '' && ADMIN_PASSWORD !== '';

export const MISSING_CREDENTIALS_REASON = 'Requer SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD no ambiente';

/** Departamento com que os e2e trabalham. Sem ele, vale o primeiro da seleção. */
const DEPARTMENT = process.env['E2E_DEPARTMENT'] ?? '';

/**
 * Entra como admin num Departamento ativo de verdade. Com um departamento só, ou com o último
 * usado neste navegador, o app entra direto; senão, escolhe na tela de seleção. Falha, dizendo o
 * motivo, se a sessão não sair da seleção: sem departamento as telas de trabalho não abrem, e cada
 * teste falharia por outra razão, ou passaria olhando a tela errada.
 */
export async function loginAsAdmin(page: Page): Promise<void> {
  await loginAs(page, ADMIN_EMAIL, ADMIN_PASSWORD);
}

/** `loginAsAdmin` com outro usuário. */
export async function loginAs(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.fill('[data-testid="email"]', email);
  await page.fill('[data-testid="password"]', password);
  await page.click('[data-testid="submit"]');
  await page.waitForURL((url) => url.pathname !== '/login', { timeout: 30_000 });

  const tarja = page.getByRole('region', { name: 'Departamento ativo' });
  const titulo = page.getByRole('heading', { level: 1, name: /^Olá, / });
  await tarja.or(titulo).first().waitFor({ timeout: 30_000 });

  if (await titulo.isVisible()) {
    const opcoes = page.getByRole('list', { name: 'Departamentos' }).getByRole('button');
    // O nome acessível do cartão é só o nome do departamento; o texto traz também a sigla.
    const nomes = await opcoes.evaluateAll((cartoes) =>
      cartoes.map((cartao) => document.getElementById(cartao.getAttribute('aria-labelledby') ?? '')?.innerText.trim() ?? ''),
    );
    const indice = DEPARTMENT === '' ? 0 : nomes.indexOf(DEPARTMENT);
    if (indice < 0 || nomes.length === 0) {
      throw new Error(
        nomes.length === 0
          ? 'O usuário não tem departamento ativo. Cadastre um antes de rodar os e2e.'
          : `E2E_DEPARTMENT="${DEPARTMENT}" não está na seleção. Disponíveis: ${nomes.join(', ')}.`,
      );
    }
    await opcoes.nth(indice).click();
    await page
      .waitForURL((url) => url.pathname !== '/selecionar-departamento', { timeout: 30_000 })
      .catch((cause: unknown) => {
        throw new Error(`"${nomes[indice]}" não foi aceito: a sessão ficou na seleção.`, { cause });
      });
    await expect(tarja).toContainText(nomes[indice] ?? '', { timeout: 30_000 });
  } else if (DEPARTMENT !== '') {
    await expect(tarja).toContainText(DEPARTMENT);
  }
}
