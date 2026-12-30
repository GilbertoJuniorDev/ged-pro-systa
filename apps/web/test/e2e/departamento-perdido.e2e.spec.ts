import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { PERFIL_PRONTO, type DepartmentDto, type UserDto } from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { FOLGA_DA_SESSAO_MS, pedirPelaSessao, tokenDaSessao, validadeDoToken } from './support/api';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { measureOverflow, waitForSettledLayout } from './support/visual-layout';
import { VISUAL_OUT_DIR } from './support/visual-state';

/**
 * O departamento em que a pessoa trabalha deixa de ser permitido, com cliques reais: perfil retirado,
 * departamento desativado, com outros a escolher, com um só e com nenhum. Ela vai à seleção, que diz o
 * que houve, e continua na mesma sessão. Cria os departamentos e a pessoa; no fim remove uns e desativa
 * a outra. Com a API em JWT_EXPIRES_IN=30s, espera a cada vez o acesso vencer: a tela parada
 * não o renova sozinha, e é o clique seguinte que leva à seleção. Faz 2 logins.
 */

test.describe.configure({ mode: 'serial' });

const PESSOA = { email: 'e2e-perdido@ged.local', password: 'Perdido-e2e-2026!' };
const PREFIXO = 'Teste e2e Perdido';
const NOMES = ['Compras', 'Obras', 'Frota'] as const;
const LARGURAS = [375, 768, 1024, 1440] as const;
type Setor = (typeof NOMES)[number];

let admin: BrowserContext;
let dela: BrowserContext;
let page: Page;
let apiUrl = '';
let pessoaId = '';
const ids = new Map<Setor, string>();
const idas: string[] = [];

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });

async function removerSetores(): Promise<void> {
  const setores = await comoAdmin<readonly DepartmentDto[]>('GET', '/departments');
  for (const { id } of setores.filter(({ nome }) => nome.startsWith(PREFIXO))) {
    await comoAdmin('DELETE', `/departments/${id}`);
  }
}

const perfisEm = (setores: readonly Setor[]) => ({
  perfilEmpresaId: null,
  departamentos: setores.map((nome) => ({ departamentoId: ids.get(nome), perfilId: PERFIL_PRONTO.GESTOR_DOCUMENTAL })),
});
const darPerfilEm = (...setores: readonly Setor[]) => comoAdmin('PATCH', `/users/${pessoaId}`, perfisEm(setores));
const ativar = (nome: Setor, isActive: boolean) => comoAdmin('PATCH', `/departments/${ids.get(nome)}`, { isActive });

const tarja = () => page.getByRole('region', { name: 'Departamento ativo' });
const cartoes = () => page.getByRole('list', { name: 'Departamentos' }).getByRole('button');
const aviso = () => page.getByRole('main').getByRole('alert');

async function escolher(nome: Setor): Promise<void> {
  await cartoes().filter({ hasText: `${PREFIXO} ${nome}` }).click();
  await expect(tarja()).toContainText(`${PREFIXO} ${nome}`, { timeout: 60_000 });
}

/** Com o acesso curto, espera vencer o que a tela tem em mãos. Diz se é o caso. */
async function esperarAcessoCurtoVencer(): Promise<boolean> {
  const { venceEm, duracao } = validadeDoToken(await tokenDaSessao(dela));
  if (duracao > 60) return false;
  await page.waitForTimeout(venceEm - Date.now() + FOLGA_DA_SESSAO_MS);
  return true;
}

const quemEsta = async (): Promise<string | undefined> =>
  ((await (await dela.request.get('/api/auth/session')).json()) as { user?: { email?: string } } | null)?.user?.email;

/** Está na seleção, que diz qual departamento perdeu, sem ir e voltar, e na mesma sessão. */
async function naSelecaoSem(nome: Setor, restam: readonly Setor[], prazo: number): Promise<void> {
  await expect(page).toHaveURL(/\/selecionar-departamento$/, { timeout: prazo });
  await expect(aviso()).toContainText(`Você não pode mais trabalhar em ${PREFIXO} ${nome}`);
  await expect(cartoes()).toHaveCount(restam.length);
  for (const resta of restam) await expect(cartoes().filter({ hasText: `${PREFIXO} ${resta}` })).toBeVisible();
  idas.length = 0;
  await page.waitForTimeout(5_000);
  expect(idas, 'a tela fica onde está').toEqual([]);
  expect(await quemEsta()).toBe(PESSOA.email);
  // Recarregar não apaga a mensagem nem entra sozinho no que restou.
  await page.reload();
  await expect(aviso()).toContainText(nome);
  await expect(page).toHaveURL(/\/selecionar-departamento$/);
}

async function medir(estado: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  const original = await page.evaluate(() => document.documentElement.className);
  for (const width of LARGURAS) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of THEME_MODES) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      await waitForSettledLayout(page);
      const caso = `${estado}--${width}--${theme}`;
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `perdido-${caso}.png`), fullPage: true });
      // O cartão se chama só pelo nome do departamento; a sigla ao lado é um complemento visual.
      const { violations } = await new AxeBuilder({ page }).disableRules(['label-content-name-mismatch']).analyze();
      expect.soft(violations.flatMap(({ id, nodes }) => nodes.map(({ target }) => `${id}: ${target.join(' ')}`)), caso).toEqual([]);
      expect.soft(await measureOverflow(page), caso).toBeNull();
    }
  }
  await page.evaluate((classes) => (document.documentElement.className = classes), original);
  await page.setViewportSize({ width: 1280, height: 800 });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(240_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  admin = await browser.newContext();
  admin.setDefaultNavigationTimeout(120_000);
  await loginAsAdmin(await admin.newPage());
  apiUrl = (await connectApi(admin.request)).url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste cria departamentos e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  await removerSetores(); // os que ficaram de uma execução interrompida
  for (const nome of NOMES) {
    const { id } = await comoAdmin<DepartmentDto>('POST', '/departments', {
      nome: `${PREFIXO} ${nome}`, sigla: `TP${nome[0]}`,
    });
    ids.set(nome, id);
  }
  const existente = (await comoAdmin<readonly UserDto[]>('GET', '/users')).find(({ email }) => email === PESSOA.email);
  if (existente) {
    pessoaId = existente.id;
    await darPerfilEm(...NOMES);
    await comoAdmin('PATCH', `/users/${pessoaId}/status`, { isActive: true });
  } else {
    const nova = { ...PESSOA, ...perfisEm(NOMES), name: 'Petra e2e', pessoaFisica: { nome: 'Petra', sobrenome: 'e2e' } };
    pessoaId = (await comoAdmin<UserDto>('POST', '/users', nova)).id;
  }

  dela = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  dela.setDefaultNavigationTimeout(120_000);
  page = await dela.newPage();
  await page.goto('/login');
  await page.fill('[data-testid="email"]', PESSOA.email);
  await page.fill('[data-testid="password"]', PESSOA.password);
  await page.click('[data-testid="submit"]');
  await expect(page).toHaveURL(/\/selecionar-departamento$/, { timeout: 60_000 });
  page.on('framenavigated', (quadro) => {
    if (quadro === page.mainFrame()) idas.push(quadro.url());
  });
  await escolher('Compras');
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  try {
    if (pessoaId) {
      await darPerfilEm();
      await comoAdmin('PATCH', `/users/${pessoaId}/status`, { isActive: false });
    }
    if (apiUrl) await removerSetores();
  } finally {
    await dela?.close();
    await admin?.close();
  }
});

test('perfil retirado: no clique seguinte vai à seleção, que diz o que houve e oferece os que restam', async () => {
  test.setTimeout(240_000);
  await page.goto('/documents?view=documentos');
  await expect(page.getByRole('main').getByRole('link', { name: 'Protocolar' })).toBeVisible();

  await darPerfilEm('Obras', 'Frota');
  await esperarAcessoCurtoVencer();
  await page.getByRole('main').getByRole('link', { name: 'Lixeira' }).click();
  // Bem antes da leitura do perfil a cada 45 segundos: é a recusa da API que avisa.
  await naSelecaoSem('Compras', ['Frota', 'Obras'], 30_000);
  await medir('varios');

  await escolher('Obras');
  await expect(page.getByText('Você não pode mais trabalhar')).toHaveCount(0);
  await page.goto('/documents?view=documentos');
  await expect(tarja()).toContainText(`${PREFIXO} Obras`);
});

test('departamento desativado: com um só a escolher, não entra nele sem dizer', async () => {
  test.setTimeout(240_000);
  await darPerfilEm('Obras', 'Frota');
  await ativar('Obras', false);
  await esperarAcessoCurtoVencer();
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Dashboard' }).filter({ visible: true }).click();
  await naSelecaoSem('Obras', ['Frota'], 30_000);
  await medir('um-so');

  await escolher('Frota');
  await ativar('Obras', true);
});

test('com a tela parada, sem nenhum que reste, diz o que houve e como pedir acesso', async () => {
  test.setTimeout(240_000);
  await page.goto('/documents?view=dossies');
  await expect(tarja()).toContainText(`${PREFIXO} Frota`);
  await darPerfilEm();
  if (await esperarAcessoCurtoVencer()) {
    await page.getByRole('main').getByRole('link', { name: 'Lixeira' }).click();
  }
  await naSelecaoSem('Frota', [], 90_000);
  await expect(page.getByRole('main')).toContainText('Peça acesso a um administrador.');
  await medir('nenhum');

  // Devolvido o perfil, entra outra vez, sem novo login.
  await darPerfilEm('Frota', 'Compras');
  await page.reload();
  await expect(aviso()).toHaveCount(0);
  await escolher('Frota');
});
