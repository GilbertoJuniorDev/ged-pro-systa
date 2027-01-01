import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import {
  MODO_USO,
  PERFIL_PRONTO,
  type AuditLogDto,
  type DocumentDto,
  type MeResponseDto,
  type PaginatedResult,
  type TipoDocumentalDto,
} from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { chamarApi, departamentoDaSessao, pedirPelaSessao, tokenDaSessao } from './support/api';
import { pessoaCom } from './support/convite';
import { hasAdminCredentials, loginAs, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { criarPerfil, darPerfis, removerPerfis } from './support/perfis';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { measureOverflow, waitForSettledLayout } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * A Auditoria com cliques reais, por quem pode e por quem não pode abrir um Documento Sigiloso: o Auditor sem
 * departamento, o Administrador, o Super Admin e a autora (`E2E_USER_EMAIL` e `E2E_USER_PASSWORD`). O Documento
 * vai para a Lixeira no fim, a autora volta aos perfis que tinha e a outra pessoa fica desativada. Faz 4 logins.
 */

test.describe.configure({ mode: 'serial' });

const AUTORA = { email: process.env['E2E_USER_EMAIL'] ?? '', password: process.env['E2E_USER_PASSWORD'] ?? '' };
const AUDA = { nome: 'Auda', email: 'e2e-auditoria@ged.local', password: 'Auditoria-e2e-2026!' };
const PERFIL = 'E2E auditoria';
const VEZ = Date.now();
const OCULTOS = {
  nome: `Oculto e2e ${VEZ}`, descricao: `Descricao-oculta-${VEZ}`, arquivo: `ficheiro-oculto-${VEZ}.pdf`,
  fundamento: `Motivo-oculto-${VEZ}`,
};
const LARGURAS = [375, 768, 1024, 1440] as const;

let admin: BrowserContext;
let autora: BrowserContext;
let auda: BrowserContext | undefined;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let autoraId = '';
let audaId = '';
let documento: DocumentDto;
let devolverPerfis: (() => Promise<unknown>) | undefined;

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });
const comoAutora = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(autora, apiUrl + rota, { method, data });

const contexto = async (browser: Browser): Promise<BrowserContext> => {
  const novo = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  novo.setDefaultNavigationTimeout(120_000);
  return novo;
};

/** Tudo o que a API respondeu a esta página, para procurar nela o que não devia ter saído. */
function gravarRespostas(page: Page): () => Promise<string> {
  const corpos: Promise<string>[] = [];
  page.on('response', (r) => {
    if (r.url().startsWith(apiUrl) && r.request().method() === 'GET') corpos.push(r.text().catch(() => ''));
  });
  return async () => (await Promise.all(corpos)).join('\n');
}

/** Os registros da autora sobre Documentos com esta ação; o mais recente vem primeiro. */
async function filtrar(page: Page, acao: string): Promise<void> {
  await page.goto('/admin/audit-logs');
  await page.getByLabel('Código da ação').fill(acao);
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(registros(page).first()).toContainText(acao === 'CRIAR_DOCUMENTO' ? 'Protocolou Documento' : 'Alterou Documento');
}
const registros = (page: Page) =>
  page.getByRole('table', { name: 'Registros de auditoria' }).locator('tbody').getByRole('row');
const detalhes = (page: Page) => page.getByRole('dialog', { name: 'Detalhes do registro' });

/** O registro do Documento Sigiloso na lista e na janela, sem nada dele na página nem na rede. */
async function verOculto(page: Page, acao: string): Promise<void> {
  const respostas = gravarRespostas(page);
  await filtrar(page, acao);
  const linha = registros(page).first();
  await expect(linha.getByText('Item sigiloso', { exact: true })).toBeVisible();
  await expect(linha).toContainText('Ocultas');
  await linha.getByRole('button', { name: /, item sigiloso$/ }).click();
  await expect(detalhes(page)).toContainText('Você não pode abrir este documento.');
  await expect(detalhes(page)).toContainText(autoraId);
  await expect(detalhes(page).getByRole('table')).toHaveCount(0);

  const saiu = `${await page.content()}\n${await respostas()}`;
  expect(saiu).toContain(autoraId);
  for (const valor of [...Object.values(OCULTOS), documento.id, documento.numeroProtocolo]) expect(saiu).not.toContain(valor);
}

/** Contraste e largura como está, nas quatro larguras e nos dois Temas, com os prints. */
async function medir(page: Page, nome: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation-duration: 0s !important; }' });
  for (const width of LARGURAS) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of THEME_MODES) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      await waitForSettledLayout(page);
      const caso = `auditoria-sigilosos-${nome}--${width}--${theme}`;
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `${caso}.png`) });
      expect(await measureOverflow(page), caso).toBeNull();
      const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.skip(AUTORA.email === '' || AUTORA.password === '', 'E2E_USER_EMAIL/E2E_USER_PASSWORD não definidas.');
  test.setTimeout(240_000);
  admin = await contexto(browser);
  await loginAsAdmin(await admin.newPage());
  const conexao = await connectApi(admin.request);
  apiUrl = conexao.url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste grava dados e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  modo = createModeSwitcher(conexao, ORIGINAL_MODE_FILE);
  await modo.restore();
  await passarAoModo(admin, modo, MODO_USO.RED);

  autora = await contexto(browser);
  await loginAs(await autora.newPage(), AUTORA.email, AUTORA.password);
  const departamentoId = await departamentoDaSessao(autora);
  autoraId = (await comoAutora<MeResponseDto>('GET', '/auth/me')).sub;
  await removerPerfis(comoAdmin, PERFIL);
  const { id: perfilId } = await criarPerfil(comoAdmin, {
    nome: PERFIL, escopo: 'DEPARTAMENTO', permissoes: ['VISUALIZAR', 'PROTOCOLAR', 'EDITAR_DOCUMENTOS', 'GERENCIAR_NIVEL_ACESSO'],
  });
  devolverPerfis = await darPerfis(comoAdmin, AUTORA.email, { perfilEmpresaId: null, departamentos: [{ departamentoId, perfilId }] });

  const [tipo] = await comoAdmin<TipoDocumentalDto[]>('GET', '/tipos-documentais');
  if (!tipo) throw new Error('Este e2e precisa de um Tipo documental.');
  documento = await pedirPelaSessao<DocumentDto>(autora, `${apiUrl}/documents`, {
    method: 'POST',
    multipart: {
      nome: OCULTOS.nome, descricao: OCULTOS.descricao, origem: 'NATO_DIGITAL', tipoDocumentalId: tipo.id, departamentoId,
      fundamento: 'OUTRO', fundamentoTexto: OCULTOS.fundamento,
      arquivo: { name: OCULTOS.arquivo, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') },
    },
  });
  await comoAutora('PATCH', `/documents/${documento.id}`, {
    nivelAcesso: 'SIGILOSO', fundamento: 'OUTRO', fundamentoTexto: OCULTOS.fundamento, accessUserIds: [autoraId],
  });
  audaId = await pessoaCom(admin.request, apiUrl, comoAdmin, AUDA, { perfilEmpresaId: PERFIL_PRONTO.AUDITOR, departamentos: [] });
});

test.afterAll(async () => {
  try {
    if (documento) await comoAutora('DELETE', `/documents/${documento.id}`, { motivo: 'Fim do e2e' }).catch(() => undefined);
    await devolverPerfis?.();
    if (apiUrl) await removerPerfis(comoAdmin, PERFIL);
    if (audaId) {
      await comoAdmin('PATCH', `/users/${audaId}`, { perfilEmpresaId: null, departamentos: [] });
      await comoAdmin('PATCH', `/users/${audaId}/status`, { isActive: false });
    }
  } finally {
    // De novo: o token da conexão do começo pode já ter vencido.
    if (modo) await createModeSwitcher(await connectApi(admin.request), ORIGINAL_MODE_FILE).restore();
    await auda?.close();
    await autora?.close();
    await admin?.close();
  }
});

test('o Auditor sem departamento chega à Auditoria pelo menu, e o Documento Sigiloso é um "Item sigiloso"', async ({ browser }) => {
  test.setTimeout(240_000);
  auda = await contexto(browser);
  const page = await auda.newPage();
  await page.goto('/login');
  await page.fill('[data-testid="email"]', AUDA.email);
  await page.fill('[data-testid="password"]', AUDA.password);
  await page.click('[data-testid="submit"]');
  await page.getByRole('link', { name: 'Abrir Configurações' }).click();
  const itens = page.getByRole('list', { name: 'Itens de Configurações' });
  await expect(itens.getByRole('heading', { level: 2 })).toHaveText(['Auditoria', 'Sobre']);
  await itens.getByRole('link', { name: /^Auditoria/ }).click();
  await expect(registros(page).first()).toBeVisible();

  // O registro de antes de ele ser Sigiloso, e o da mudança.
  await verOculto(page, 'CRIAR_DOCUMENTO');
  await verOculto(page, 'ATUALIZAR_DOCUMENTO');
});

for (const modoUso of [MODO_USO.RED, MODO_USO.GED]) {
  test(`${modoUso}: a lista e a janela se leem nas quatro larguras e nos dois Temas`, async () => {
    test.setTimeout(240_000);
    const page = auda?.pages()[0];
    if (!page) throw new Error('Sem sessão: o primeiro teste não entrou.');
    await passarAoModo(admin, modo, modoUso);
    await filtrar(page, 'ATUALIZAR_DOCUMENTO');
    await expect(registros(page).first()).toContainText('Item sigiloso');
    await medir(page, `lista-${modoUso.toLowerCase()}`);
    await registros(page).first().getByRole('button').click();
    await medir(page, `janela-${modoUso.toLowerCase()}`);
  });
}

test('o Administrador e o Super Admin também não o leem, até serem liberados', async () => {
  test.setTimeout(240_000);
  await comoAdmin('PATCH', `/users/${audaId}`, { perfilEmpresaId: PERFIL_PRONTO.ADMINISTRADOR, departamentos: [] });
  await auda?.clearCookies();
  const daAuda = auda?.pages()[0];
  if (!daAuda) throw new Error('Sem sessão: o primeiro teste não entrou.');
  await loginAs(daAuda, AUDA.email, AUDA.password);
  const doSuperAdmin = await admin.newPage();
  for (const page of [daAuda, doSuperAdmin]) await verOculto(page, 'ATUALIZAR_DOCUMENTO');

  const { sub: superAdminId } = await comoAdmin<MeResponseDto>('GET', '/auth/me');
  await comoAutora('PATCH', `/documents/${documento.id}`, { accessUserIds: [autoraId, superAdminId] });
  await filtrar(doSuperAdmin, 'CRIAR_DOCUMENTO');
  await expect(registros(doSuperAdmin).first()).toContainText(documento.id);
  await registros(doSuperAdmin).first().getByRole('button').click();
  await expect(detalhes(doSuperAdmin)).toContainText(OCULTOS.nome);
  await verOculto(daAuda, 'CRIAR_DOCUMENTO');

  await comoAutora('PATCH', `/documents/${documento.id}`, { accessUserIds: [autoraId] });
  await verOculto(doSuperAdmin, 'CRIAR_DOCUMENTO');
});

test('procurar pelo que está oculto dá o mesmo que procurar pelo que não existe', async () => {
  const buscar = (valor: string) =>
    comoAdmin<PaginatedResult<AuditLogDto>>('GET', `/audit-logs?acao=${encodeURIComponent(valor)}`);
  const nada = await buscar('nada-com-este-nome');
  expect(nada).toMatchObject({ data: [], total: 0 });
  for (const valor of [OCULTOS.nome, documento.id, documento.numeroProtocolo]) expect(await buscar(valor)).toEqual(nada);
});

test('quem não tem "Consultar Auditoria" não a vê no menu, não a abre e a API recusa', async () => {
  test.setTimeout(120_000);
  const [page] = autora.pages();
  if (!page) throw new Error('A autora não entrou.');
  await page.goto('/configuracoes');
  const itens = page.getByRole('list', { name: 'Itens de Configurações' }).getByRole('heading', { level: 2 });
  await expect(itens.last()).toHaveText('Sobre');
  await expect(itens.filter({ hasText: 'Auditoria' })).toHaveCount(0);
  await page.goto('/admin/audit-logs');
  expect(new URL(page.url()).pathname).toBe('/');

  const recusa = await chamarApi(autora.request, `${apiUrl}/audit-logs`, { method: 'GET', token: await tokenDaSessao(autora) });
  expect(recusa.status()).toBe(403);
});
