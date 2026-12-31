import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  MODO_USO,
  type ArquivoDto,
  type DocumentDto,
  type DossieDto,
  type PaginatedResult,
} from '@ged/types';
import { dataHoraNoFusoDaInstancia, THEME_MODES } from '@ged/utils';

import { departamentoDaSessao, deTodosOsDepartamentos, pedirPelaSessao } from './support/api';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { measureOverflow } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Protocolar com clique real e gravação de verdade: comprovante, rede que cai depois de a API
 * registrar, clique duplo, recusas e troca de departamento em outra aba. Grava os prints dos estados
 * que o harness não abre. No fim, os documentos criados vão para a Lixeira, que é até onde a API
 * deixa ir. Precisa de dois departamentos e, no da sessão, de um Arquivo com Dossiê aberto e com
 * Classe e de uma Classe `010.1`.
 */

test.describe.configure({ mode: 'serial' });

const MARCA = `Protocolo e2e ${Date.now()}`;
const LARGURAS = [375, 768, 1024, 1440] as const;

let context: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';

const pedir = <T>(method: string, caminho: string, data?: unknown): Promise<T | undefined> =>
  pedirPelaSessao<T | undefined>(context, apiUrl + caminho, { method, data });

async function criados(nome = MARCA): Promise<readonly DocumentDto[]> {
  const pagina = await pedir<PaginatedResult<DocumentDto>>(
    'GET',
    `/documents?departamentoId=${await departamentoDaSessao(context)}&limit=100&search=${encodeURIComponent(nome)}`,
  );
  return pagina?.data ?? [];
}

const principal = () => page.getByRole('main');
const nome = () => principal().getByLabel(/^Nome/);
const enviar = () => principal().getByRole('button', { name: 'Protocolar Documento' });
const comprovante = () => principal().getByRole('region', { name: 'Documento protocolado' });

async function escolher(campo: RegExp, opcao: string | RegExp): Promise<void> {
  await principal().getByLabel(campo).click();
  await page.locator('[popover]:popover-open').getByRole('option', { name: opcao }).first().click();
}

async function anexar(name: string, mimeType = 'application/pdf', buffer = Buffer.from(`%PDF-1.4\n%${name}\n%%EOF\n`)): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType, buffer });
}

/** Formulário novo com tudo o que é obrigatório, menos onde guardar. */
async function comecar(titulo: string): Promise<void> {
  // Anexar antes de a tela estar viva se perde: os Tipos documentais só são pedidos por ela.
  // Sai da tela anterior antes de esperar: um pedido dela ainda em curso contaria como o da nova.
  await page.goto('about:blank');
  const viva = page.waitForResponse((r) => r.url().startsWith(apiUrl) && r.url().includes('/tipos-documentais'));
  await page.goto('/documents/upload');
  await viva;
  await anexar(`${titulo}.pdf`);
  await expect(nome()).toHaveValue(titulo);
  await escolher(/^Tipo documental/, /./);
  await escolher(/^Origem/, 'Nato-digital');
}

async function marcarAvulso(): Promise<void> {
  await principal().getByText('Documento avulso, sem Dossiê').click();
}

/** Contraste e largura da tela como está, com os prints. Volta à largura de trabalho. */
async function medir(estado: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  const estilo = await page.addStyleTag({
    content: `nextjs-portal, [data-sonner-toaster] { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  const original = await page.evaluate(() => document.documentElement.className);
  for (const width of LARGURAS) {
    await page.setViewportSize({ width, height: 1900 });
    for (const theme of THEME_MODES) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      const caso = `protocolo-${estado}--${width}--${theme}`;
      expect(await measureOverflow(page), caso).toBeNull();
      const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `${caso}.png`) });
    }
  }
  await page.evaluate((classe) => {
    document.documentElement.className = classe;
  }, original);
  await estilo.evaluate((el) => el.parentNode?.removeChild(el));
  await page.setViewportSize({ width: 1280, height: 800 });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(240_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultNavigationTimeout(120_000);
  context.setDefaultTimeout(20_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  const api = await connectApi(context.request);
  if (!['localhost', '127.0.0.1'].includes(new URL(api.url).hostname)) {
    throw new Error(`Este teste grava dados e só roda contra uma API local; esta é ${api.url}.`);
  }
  apiUrl = api.url;
  modo = createModeSwitcher(api, ORIGINAL_MODE_FILE);
  await modo.restore();
  await passarAoModo(context, modo, MODO_USO.GED);
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  try {
    if (apiUrl) {
      // No GED a exclusão é um pedido, que outra pessoa decide: a direta é a do RED.
      await modo?.ensure(MODO_USO.RED);
      // O último teste troca de departamento, e os documentos dos outros testes ficaram no de antes.
      const deixados = await deTodosOsDepartamentos<DocumentDto>(
        (rota) => pedirPelaSessao(context, apiUrl + rota, { method: 'GET' }),
        '/documents',
        `&search=${encodeURIComponent(MARCA)}`,
      );
      for (const { id } of deixados) await pedir('DELETE', `/documents/${id}`, { motivo: 'Criado pelo e2e' });
    }
  } finally {
    await modo?.restore();
    await context?.close();
  }
});

test('GED: num Dossiê achado pelo Arquivo, com a Classe herdada, até o comprovante e o Detalhe', async () => {
  test.setTimeout(240_000);
  const departamento = await departamentoDaSessao(context);
  const dossies = await pedir<PaginatedResult<DossieDto>>(
    'GET',
    `/dossies?limit=100&status=ABERTO&departamentoId=${departamento}`,
  );
  const dossie = dossies?.data.find((d) => d.arquivoId && d.classeId && d.nivelAcesso !== 'SIGILOSO');
  if (!dossie) throw new Error('Falta um Dossiê aberto, com Classe e dentro de um Arquivo.');
  const arquivo = await pedir<ArquivoDto>('GET', `/arquivos/${dossie.arquivoId ?? ''}`);

  const titulo = `${MARCA} no Dossiê`;
  await comecar(titulo);
  await expect(principal().getByLabel(/^Dossiê/)).toBeDisabled();
  await escolher(/^Arquivo/, new RegExp(arquivo?.codigo ?? ''));
  await escolher(/^Dossiê/, dossie.nome);
  await expect(principal().getByText('Herdada do Dossiê.')).toBeVisible();
  await medir('ged-dossie');
  await enviar().click();

  await expect(comprovante()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Documento protocolado' })).toBeFocused();
  const [gravado, ...outros] = await criados(titulo);
  expect(outros).toEqual([]);
  expect(gravado).toMatchObject({ nome: titulo, dossieId: dossie.id, departamentoId: departamento });
  await expect(comprovante()).toContainText(gravado?.numeroProtocolo ?? 'sem número');
  await expect(comprovante()).toContainText(dataHoraNoFusoDaInstancia(new Date(gravado?.createdAt ?? 0)));
  await expect(comprovante()).toContainText(gravado?.hashSha256 ?? 'sem hash');
  await medir('comprovante');

  await comprovante().getByRole('button', { name: 'Protocolar outro documento' }).click();
  await expect(page.getByRole('heading', { name: 'Protocolar Documento' })).toBeFocused();
  await expect(nome()).toHaveValue('');
  await page.goto(`/documents/${gravado?.id ?? ''}`);
  await expect(principal()).toContainText(gravado?.numeroProtocolo ?? 'sem número');
});

test('a resposta se perde depois do registro: tentar de novo não cria outro', async () => {
  test.setTimeout(240_000);
  const titulo = `${MARCA} rede`;
  await comecar(titulo);
  await principal().getByLabel('Descrição').fill('Digitada antes da queda');
  await marcarAvulso();
  await escolher(/^Classe/, /^010\.1/);
  let perdidas = 0;
  await page.route(`${apiUrl}/documents`, async (rota) => {
    if (rota.request().method() !== 'POST') return rota.continue();
    await rota.fetch();
    perdidas += 1;
    await rota.abort('connectionreset');
  });
  await enviar().click();

  const falha = principal().getByRole('alert');
  await expect(falha).toContainText('não será criado outra vez');
  await expect(falha).toBeFocused();
  expect(perdidas).toBe(1);
  expect(await criados(titulo)).toHaveLength(1);
  await expect(principal().getByLabel('Descrição')).toHaveValue('Digitada antes da queda');
  await expect(principal().getByText(`${titulo}.pdf`)).toBeVisible();
  await medir('falha');

  await page.unroute(`${apiUrl}/documents`);
  await enviar().click();
  await expect(comprovante()).toContainText('já tinha sido registrado na tentativa anterior');
  const gravados = await criados(titulo);
  expect(gravados).toHaveLength(1);
  await expect(comprovante()).toContainText(gravados[0]?.numeroProtocolo ?? 'sem número');
});

test('clique duplo registra um só, com o progresso à vista e o formulário travado', async () => {
  test.setTimeout(240_000);
  const titulo = `${MARCA} duplo`;
  await comecar(titulo);
  await marcarAvulso();
  await escolher(/^Classe/, /^010\.1/);
  let liberar = () => {};
  const espera = new Promise<void>((resolve) => {
    liberar = resolve;
  });
  let envios = 0;
  await page.route(`${apiUrl}/documents`, async (rota) => {
    if (rota.request().method() !== 'POST') return rota.continue();
    envios += 1;
    await espera;
    await rota.continue();
  });
  await enviar().dblclick();
  await expect(principal().getByRole('progressbar', { name: 'Envio do documento' })).toBeVisible();
  await expect(nome()).toBeDisabled();
  await medir('enviando');
  liberar();

  await expect(comprovante()).toBeVisible();
  await page.unroute(`${apiUrl}/documents`);
  expect(envios).toBe(1);
  expect(await criados(titulo)).toHaveLength(1);
});

test('recusa tamanho e tipo sem mexer no que já foi preenchido', async () => {
  test.setTimeout(120_000);
  await comecar(`${MARCA} recusa`);
  await nome().fill('Nome digitado');
  await anexar('grande.pdf', 'application/pdf', Buffer.alloc(26_214_401));
  await expect(principal().getByRole('alert')).toContainText('maior que 25MB');
  await anexar('pacote.zip', 'application/zip');
  await expect(principal().getByRole('alert')).toContainText('Tipo de documento não permitido');
  await expect(principal().getByText(`${MARCA} recusa.pdf`)).toBeVisible();
  await anexar('outro.pdf');
  await expect(principal().getByRole('alert')).toHaveCount(0);
  await expect(nome()).toHaveValue('Nome digitado');

  await enviar().click();
  await expect(principal().getByText('Escolha o Dossiê ou marque documento avulso')).toBeVisible();
  await medir('campos-a-corrigir');

  // Cancelar é um link: pergunta antes de perder o que foi digitado.
  await principal().getByRole('link', { name: 'Cancelar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Continuar editando' }).click();
  await expect(nome()).toHaveValue('Nome digitado');
});

test('departamento trocado em outra aba: só envia depois de a pessoa confirmar', async () => {
  test.setTimeout(240_000);
  const titulo = `${MARCA} aba`;
  const tarja = (tela: Page) => tela.getByRole('region', { name: 'Departamento ativo' });
  await comecar(titulo);
  const outra = await context.newPage();
  await outra.goto('/sobre');
  await tarja(outra).getByRole('button', { name: 'Trocar departamento' }).click();
  const opcoes = outra.getByRole('list', { name: 'Departamentos' });
  const antes = (await opcoes.locator('[aria-current="true"]').innerText()).trim();
  const novo = opcoes.getByRole('button').filter({ hasNot: outra.locator('[aria-current]'), hasNotText: antes }).first();
  const depois = (await novo.innerText()).trim();
  await novo.click();
  await expect(tarja(outra)).toContainText(depois);
  await outra.close();
  await page.bringToFront();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await expect(tarja(page)).toContainText(depois);
  await expect(enviar()).toBeDisabled();
  await expect(principal().getByText(antes, { exact: true })).toBeVisible();
  await medir('outro-departamento');
  await principal().getByRole('button', { name: `Usar ${depois}` }).click();
  await expect(nome()).toHaveValue(titulo);
  await marcarAvulso();
  await escolher(/^Classe/, /./);
  await enviar().click();

  await expect(comprovante()).toContainText(depois);
  const [gravado] = await criados(titulo);
  const departamentos = await pedir<{ id: string; nome: string }[]>('GET', '/departments');
  expect(departamentos?.find((d) => d.id === gravado?.departamentoId)?.nome).toBe(depois);
});

test('RED: avulso sem Categoria', async () => {
  test.setTimeout(240_000);
  await passarAoModo(context, modo, MODO_USO.RED);
  const titulo = `${MARCA} sem categoria`;
  await comecar(titulo);
  await marcarAvulso();
  await expect(principal().getByLabel('Categoria (opcional)')).toBeVisible();
  await expect(principal().getByText(/Classe/)).toHaveCount(0);
  await medir('red-avulso');
  await enviar().click();

  await expect(comprovante()).toBeVisible();
  expect(await criados(titulo)).toEqual([expect.objectContaining({ classeId: null, dossieId: null })]);
});
