import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { MODO_USO, PERFIL_PRONTO, type DepartmentListItemDto, type ModoUso, type ModoUsoDto } from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { pedirPelaSessao } from './support/api';
import { pessoaCom } from './support/convite';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { measureOverflow, waitForSettledLayout } from './support/visual-layout';
import { VISUAL_OUT_DIR } from './support/visual-state';

/**
 * A seleção de departamento com o perfil e as pendências de cada um, com cliques reais: os números são os
 * totais das listas da própria pessoa; contagem lenta ou com erro não prende os cartões; e o que muda com a
 * tela aberta aparece ao voltar a ela. Usa o Acervo dos fixtures (departamentos FIN e RH) e uma pessoa sua,
 * que no fim fica sem perfis e desativada. Não cria item no Acervo. Devolve o Modo de uso como estava.
 * Faz 3 logins.
 */

test.describe.configure({ mode: 'serial' });

const PESSOA = { nome: 'Selma', email: 'e2e-pendencias@ged.local', password: 'Pendencias-e2e-2026!' };
const LARGURAS = [375, 768, 1024, 1440] as const;
const PENDENCIAS = '**/dashboard/pendencias';

let admin: BrowserContext;
let dela: BrowserContext;
let page: Page;
let apiUrl = '';
let pessoaId = '';
let modoInicial: ModoUso = MODO_USO.GED;
let fin: DepartmentListItemDto;
let rh: DepartmentListItemDto;

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });

const comoEla = <T>(rota: string): Promise<T> => pedirPelaSessao<T>(dela, apiUrl + rota, { method: 'GET' });
const totalDe = async (rota: string): Promise<number> => (await comoEla<{ total: number }>(rota)).total;

const perfis = (departamentos: readonly (readonly [string, string])[]) => ({
  perfilEmpresaId: null,
  departamentos: departamentos.map(([departamentoId, perfilId]) => ({ departamentoId, perfilId })),
});
const perfisDosDois = () =>
  perfis([
    [fin.id, PERFIL_PRONTO.GESTOR_DOCUMENTAL],
    [rh.id, PERFIL_PRONTO.CONSULTA],
  ]);

const cartoes = (tela: Page = page) => tela.getByRole('list', { name: 'Departamentos' }).getByRole('button');
const cartao = (nome: string, tela: Page = page) => cartoes(tela).filter({ hasText: nome });
const emGed = async () => (await comoAdmin<ModoUsoDto>('GET', '/modo-uso')).modoUso === MODO_USO.GED;
/** A API recusa a troca para o modo em que já está. */
async function mudarModo(modoUso: ModoUso): Promise<void> {
  if ((await comoAdmin<ModoUsoDto>('GET', '/modo-uso')).modoUso !== modoUso) {
    await comoAdmin('PATCH', '/modo-uso', { modoUso });
  }
}

const quantos = (total: number, um: string, varios: string) => `${total} ${total === 1 ? um : varios}`;

/** O que o cartão deve dizer, pelos totais das próprias listas dela. */
async function pelasListas(departamentoId: string, abreFila: boolean): Promise<string> {
  const vencidos = await totalDe(`/documents?departamentoId=${departamentoId}&validade=VENCIDOS&limit=1`);
  const fila = abreFila
    ? (await totalDe(`/classificar-documentos/dossies?departamentoId=${departamentoId}&limit=1`)) +
      (await totalDe(
        `/classificar-documentos/documentos?departamentoId=${departamentoId}&incluirSemDepartamento=true&limit=1`,
      ))
    : 0;
  const partes = [
    vencidos ? quantos(vencidos, 'documento vencido', 'documentos vencidos') : '',
    fila ? quantos(fila, 'item para classificar', 'itens para classificar') : '',
  ].filter(Boolean);
  return partes.join(' · ') || 'Nenhuma pendência';
}

/** Voltar à aba: é quando a tela aberta relê o que pode ter mudado. */
const voltarAAba = () => page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));

/** Segura os pedidos das contagens até chamar o que devolve. */
async function segurarContagens(): Promise<() => void> {
  let liberar = () => {};
  const seguro = new Promise<void>((resolve) => (liberar = resolve));
  await page.route(PENDENCIAS, async (rota) => {
    await seguro;
    // A tela que o pediu pode já ter saído.
    await rota.continue().catch(() => undefined);
  });
  return liberar;
}

async function irASelecao(): Promise<void> {
  await page.goto('/selecionar-departamento');
  await expect(cartoes().first()).toBeVisible();
}

async function medir(estado: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  const original = await page.evaluate(() => document.documentElement.className);
  // Sem transições: o print sai com as cores do Tema, e não a meio caminho.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of LARGURAS) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of THEME_MODES) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      await waitForSettledLayout(page);
      const caso = `${estado}--${width}--${theme}`;
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `pendencias-${caso}.png`), fullPage: true });
      // O cartão se chama só pelo nome do departamento; o resto é a sua descrição.
      const { violations } = await new AxeBuilder({ page }).disableRules(['label-content-name-mismatch']).analyze();
      expect.soft(violations.flatMap(({ id, nodes }) => nodes.map(({ target }) => `${id}: ${target.join(' ')}`)), caso).toEqual([]);
      expect.soft(await measureOverflow(page), caso).toBeNull();
    }
  }
  await page.evaluate((classes) => (document.documentElement.className = classes), original);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: null });
}

async function entrar(): Promise<void> {
  await page.goto('/login');
  await page.fill('[data-testid="email"]', PESSOA.email);
  await page.fill('[data-testid="password"]', PESSOA.password);
  await page.click('[data-testid="submit"]');
  await expect(page).toHaveURL(/\/selecionar-departamento$/, { timeout: 60_000 });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000);
  admin = await browser.newContext();
  admin.setDefaultNavigationTimeout(120_000);
  await loginAsAdmin(await admin.newPage());
  apiUrl = (await connectApi(admin.request)).url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste troca o Modo de uso e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  const departamentos = await comoAdmin<readonly DepartmentListItemDto[]>('GET', '/departments');
  const daSigla = (sigla: string) => {
    const achado = departamentos.find((d) => d.sigla === sigla && d.isActive);
    if (!achado) throw new Error(`Falta o departamento ${sigla} dos fixtures.`);
    return achado;
  };
  fin = daSigla('FIN');
  rh = daSigla('RH');
  modoInicial = (await comoAdmin<ModoUsoDto>('GET', '/modo-uso')).modoUso;
  pessoaId = await pessoaCom(admin.request, apiUrl, comoAdmin, PESSOA, perfisDosDois());

  dela = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  dela.setDefaultNavigationTimeout(120_000);
  page = await dela.newPage();
  await entrar();
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  try {
    if (apiUrl) await mudarModo(modoInicial);
    if (pessoaId) {
      await comoAdmin('PATCH', `/users/${pessoaId}`, perfis([]));
      await comoAdmin('PATCH', `/users/${pessoaId}/status`, { isActive: false });
    }
  } finally {
    await dela?.close();
    await admin?.close();
  }
});

test('cada cartão diz o perfil e as pendências das listas da própria pessoa', async () => {
  await mudarModo(MODO_USO.GED);
  await irASelecao();
  const doFin = await pelasListas(fin.id, true);
  // O Acervo dos fixtures tem vencidos e itens para classificar no FIN: sem eles nada se provaria.
  expect(doFin).toMatch(/vencidos? · \d+ ite(m|ns) para classificar/);
  // Consulta não abre a fila: no RH só os vencidos.
  const doRh = await pelasListas(rh.id, false);

  await expect(cartao(fin.nome)).toHaveAccessibleName(fin.nome);
  await expect(cartao(fin.nome)).toHaveAccessibleDescription(`FIN Perfil: Gestor documental ${doFin}`);
  await expect(cartao(rh.nome)).toHaveAccessibleDescription(`RH Perfil: Consulta ${doRh}`);
  await medir('ged');

  // Pelo teclado, e a lista aberta mostra o mesmo número do cartão.
  await cartao(fin.nome).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Departamento ativo' })).toContainText(fin.nome);
  const vencidos = /^(\d+) documento/.exec(doFin)?.[1] ?? '';
  await page.goto('/documents?view=documentos&validade=VENCIDOS');
  await expect(page.getByRole('region', { name: 'Indicadores dos documentos' }).getByRole('link', { name: /Vencidos/ })).toContainText(vencidos);
});

test('contagem lenta: os cartões aparecem e funcionam antes dela, sem zero', async () => {
  const liberar = await segurarContagens();
  try {
    await irASelecao();
    for (const nome of [fin.nome, rh.nome]) {
      await expect(cartao(nome)).toContainText('Contando pendências…');
      await expect(cartao(nome)).not.toContainText(/\d|Nenhuma/);
      await expect(cartao(nome)).toBeEnabled();
    }
    await medir('contando');
    await cartao(rh.nome).click();
    await expect(page.getByRole('region', { name: 'Departamento ativo' })).toContainText(rh.nome);
  } finally {
    liberar();
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

test('contagem com erro: diz que não sabe, sem aviso que atrapalhe, e o cartão funciona', async () => {
  await page.route(PENDENCIAS, (rota) =>
    rota.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, error: { statusCode: 500 } }) }),
  );
  try {
    await irASelecao();
    // Depois das novas tentativas.
    await expect(cartao(fin.nome)).toContainText('Pendências indisponíveis', { timeout: 30_000 });
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
    await expect(cartao(fin.nome)).not.toContainText(/\d|Nenhuma/);
    await medir('indisponivel');
    await cartao(fin.nome).click();
    await expect(page.getByRole('region', { name: 'Departamento ativo' })).toContainText(fin.nome);
  } finally {
    await page.unroute(PENDENCIAS);
  }
});

test('com a seleção aberta: o Modo de uso e um perfil mudam, e a tela acompanha ao voltar a ela', async () => {
  await mudarModo(MODO_USO.GED);
  await irASelecao();
  await expect(cartao(fin.nome)).toContainText('para classificar');

  await mudarModo(MODO_USO.RED);
  await voltarAAba();
  await expect(cartao(fin.nome)).not.toContainText('para classificar');
  await expect(cartao(fin.nome)).toContainText('vencido');
  expect(await emGed()).toBe(false);
  await medir('red');
  await mudarModo(MODO_USO.GED);

  await comoAdmin('PATCH', `/users/${pessoaId}`, perfis([[fin.id, PERFIL_PRONTO.GESTOR_DOCUMENTAL]]));
  try {
    await voltarAAba();
    // O departamento perdido sai da seleção, com a tela que fica para quem só tem um.
    await expect(cartao(rh.nome)).toHaveCount(0, { timeout: 30_000 });
  } finally {
    await comoAdmin('PATCH', `/users/${pessoaId}`, perfisDosDois());
  }
});

test('sair e entrar outra pessoa no mesmo navegador não mostra as contagens da anterior', async () => {
  await mudarModo(MODO_USO.GED);
  await irASelecao();
  await expect(cartao(rh.nome)).toContainText('Consulta');
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login/);

  const liberar = await segurarContagens();
  try {
    await page.fill('[data-testid="email"]', process.env['SEED_ADMIN_EMAIL'] ?? '');
    await page.fill('[data-testid="password"]', process.env['SEED_ADMIN_PASSWORD'] ?? '');
    await page.click('[data-testid="submit"]');
    await expect(page).toHaveURL(/\/selecionar-departamento$/, { timeout: 60_000 });
    // Antes de a contagem dela chegar, nada do que a outra viu.
    await expect(cartao(rh.nome)).toContainText('Todos os departamentos');
    await expect(cartao(rh.nome)).toContainText('Contando pendências…');
  } finally {
    liberar();
  }
  // O Super Admin abre a fila em todos: no RH há o que classificar, que a outra pessoa não via.
  await expect(cartao(rh.nome)).toContainText('para classificar', { timeout: 30_000 });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await medir('todos');
});
