import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { MODO_USO, type ClasseDto, type DashboardSummaryDto, type DocumentDto, type MeResponseDto, type TemporalidadeDto, type TipoDocumentalDto } from '@ged/types';
import { deriveSemanticTokens, THEME_MODES, type Palette, type ThemeMode } from '@ged/utils';

import { departamentoDaSessao, pedirPelaSessao, type CorpoDoPedido } from './support/api';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { passarAoModo, refreshSession } from './support/visual-check';
import { fullContentHeight, measureOverflow, waitForSettledLayout } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Gráficos e documentos recentes do Dashboard, com cliques reais.
 *
 * Põe um documento na Fase Intermediária e outro na Permanente, pela API, no departamento da sessão
 * ou, se ele não tem Classe de Guarda permanente, no primeiro que tenha. No fim eles vão para a
 * Lixeira, e a execução seguinte os restaura em vez de criar outros. Os casos que a massa não tem
 * (muitas Classes, nomes longos, Paleta extrema, usuário removido) são simulados na resposta. 1 login.
 */

test.describe.configure({ mode: 'serial' });

const PREFIXO = 'Teste e2e gráfico';
const LARGURAS = [375, 768, 1024, 1440] as const;
const PALETAS: readonly (readonly [string, Palette])[] = [
  ['amarela', { primaryColor: '#facc15', secondaryColor: '#fef08a', backgroundColor: '#7f1d1d' }],
  ['preta', { primaryColor: '#000000', secondaryColor: '#ffffff', backgroundColor: '#808080' }],
];
const SEM_ESPACOS = `Processo_administrativo_${'sem_espacos_'.repeat(8)}`;

let context: BrowserContext;
let page: Page;
let apiUrl = '';
let departamentoId = '';
let modo: ModeSwitcher | undefined;

const api = <T>(method: string, rota: string, corpo: CorpoDoPedido = {}): Promise<T> =>
  pedirPelaSessao<T>(context, apiUrl + rota, { method, ...corpo });

interface Lista {
  readonly data: readonly DocumentDto[];
  readonly total: number;
}

const meus = async (rota: string): Promise<readonly DocumentDto[]> =>
  (await api<Lista>('GET', `${rota}?departamentoId=${departamentoId}&limit=100&search=${encodeURIComponent(PREFIXO)}`)).data;

/** O primeiro destes departamentos com uma Classe de Guarda permanente, e a Classe. */
async function ondeTestar(departamentos: readonly string[]): Promise<{ readonly id: string; readonly classe: ClasseDto } | undefined> {
  const permanentes: ClasseDto[] = [];
  for (const classe of await api<readonly ClasseDto[]>('GET', '/classes')) {
    if (!classe.folha || !classe.isActive) continue;
    const versoes = await api<readonly TemporalidadeDto[]>('GET', `/classes/${classe.id}/temporalidades`);
    if (versoes.some(({ destinacao }) => destinacao === 'GUARDA_PERMANENTE')) permanentes.push(classe);
  }
  for (const id of departamentos) {
    const classe = permanentes.find(({ departamentoIds }) => departamentoIds.length === 0 || departamentoIds.includes(id));
    if (classe) return { id, classe };
  }
  return undefined;
}

/** Os dois documentos do teste, nas Fases pedidas. Exige o modo GED. */
async function prepararFases(classe: ClasseDto): Promise<void> {
  const naLixeira = (await api<Lista>('GET', `/documents/lixeira?departamentoId=${departamentoId}&limit=100`)).data;
  for (const { id, nome } of naLixeira) if (nome.startsWith(PREFIXO)) await api('POST', `/documents/${id}/restaurar`);
  const existentes = await meus('/documents');
  const [tipo] = await api<readonly TipoDocumentalDto[]>('GET', '/tipos-documentais');

  for (const fase of ['INTERMEDIARIA', 'PERMANENTE'] as const) {
    const nome = `${PREFIXO} ${fase}`;
    const documento =
      existentes.find((d) => d.nome === nome) ??
      (await api<DocumentDto>('POST', '/documents', {
        multipart: {
          arquivo: { name: 'grafico.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') },
          nome,
          departamentoId,
          classeId: classe.id,
          tipoDocumentalId: tipo?.id ?? '',
          origem: 'NATO_DIGITAL',
          nivelAcesso: 'PUBLICO',
        },
      }));
    if (documento.fase === 'CORRENTE') {
      await api('PATCH', `/documents/${documento.id}/transferir`, { data: { justificativa: 'Transferência do teste, antes do prazo' } });
    }
    if (fase === 'PERMANENTE' && documento.fase !== 'PERMANENTE') await api('PATCH', `/documents/${documento.id}/recolher`);
  }
}

const grafico = (nome: string) => page.getByRole('region', { name: nome, exact: true });

/** O que o gráfico diz em texto: rótulo e número de cada linha. */
async function linhas(nome: string): Promise<Record<string, number>> {
  const itens = await grafico(nome).getByRole('listitem').allInnerTexts();
  return Object.fromEntries(
    itens.map((texto) => {
      const [rotulo = '', numero = ''] = texto.split('\n').map((parte) => parte.trim()).filter(Boolean);
      return [rotulo, Number(numero.replaceAll('.', ''))];
    }),
  );
}

const soma = (valores: Record<string, number>): number => Object.values(valores).reduce((a, b) => a + b, 0);

async function totalDasListas(): Promise<number> {
  const paginas = await page.getByText(/^\d+ \S.* · Página/).allInnerTexts();
  return paginas.reduce((total, texto) => total + Number.parseInt(texto, 10), 0);
}

async function totalDeDocumentos(filtro = ''): Promise<number> {
  return (await api<Lista>('GET', `/documents?departamentoId=${departamentoId}&limit=1${filtro}`)).total;
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(240_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  context.setDefaultNavigationTimeout(120_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  const cliente = await connectApi(context.request);
  apiUrl = cliente.url;
  const ativo = await departamentoDaSessao(context);
  modo = createModeSwitcher(cliente, ORIGINAL_MODE_FILE);
  await modo.restore();
  await passarAoModo(context, modo, MODO_USO.GED);
  const { departamentos } = await api<MeResponseDto>('GET', '/auth/me');
  const lugar = await ondeTestar([ativo, ...departamentos.map(({ id }) => id)]);
  if (!lugar) throw new Error('Nenhum departamento tem Classe de Guarda permanente.');
  await refreshSession(context, MODO_USO.GED, { selectedDepartmentId: lugar.id });
  departamentoId = lugar.id;
  await prepararFases(lugar.classe);
});

test.afterAll(async () => {
  if (departamentoId) {
    // A exclusão direta só existe no RED.
    await modo?.ensure(MODO_USO.RED);
    for (const { id } of await meus('/documents')) {
      await api('DELETE', `/documents/${id}`, { data: { motivo: 'Fim do teste e2e' } });
    }
  }
  await modo?.restore();
  await context?.close();
});

test('GED: Fase com Permanente, Destinação e Classe somam os documentos do departamento', async () => {
  test.setTimeout(180_000);
  await passarAoModo(context, modo, MODO_USO.GED);
  await page.goto('/');
  await expect(grafico('Documentos por fase')).toBeVisible();

  const fases = await linhas('Documentos por fase');
  const total = await totalDeDocumentos();
  expect(soma(fases)).toBe(total);
  expect(fases['Permanente']).toBeGreaterThan(0);
  for (const [rotulo, fase] of [['Corrente', 'CORRENTE'], ['Intermediária', 'INTERMEDIARIA'], ['Permanente', 'PERMANENTE']] as const) {
    expect(fases[rotulo], rotulo).toBe(await totalDeDocumentos(`&fase=${fase}`));
  }
  expect(soma(await linhas('Documentos por Classe'))).toBe(total);
  expect(soma(await linhas('Documentos por nível de acesso'))).toBe(total);

  const semDestinacao = total - soma(await linhas('Documentos por destinação final'));
  const aviso = grafico('Documentos por destinação final').getByText(/sem destinação definida/);
  if (semDestinacao > 0) await expect(aviso).toContainText(String(semDestinacao));
  else await expect(aviso).toHaveCount(0);

  await expect(grafico('Documentos por Tipo documental')).toHaveCount(0);
  await expect(page.getByText(/por departamento/i)).toHaveCount(0);
});

test('GED: "Classificar agora" abre a fila com o mesmo número de itens', async () => {
  test.setTimeout(120_000);
  await passarAoModo(context, modo, MODO_USO.GED);
  await page.goto('/');
  const texto = await grafico('Documentos por destinação final').getByText(/sem Classe na fila/).innerText();
  await page.getByRole('link', { name: 'Classificar agora' }).click();
  await page.waitForURL('**/documents/classificar-documentos');
  await expect.poll(totalDasListas, { timeout: 15_000 }).toBe(Number.parseInt(texto, 10));
});

test('RED: Tipo documental, Nível de acesso e mês, sem Fase, Destinação nem Classe', async () => {
  test.setTimeout(120_000);
  await passarAoModo(context, modo, MODO_USO.RED);
  await page.goto('/');
  await expect(grafico('Documentos por Tipo documental')).toBeVisible();

  const total = await totalDeDocumentos();
  expect(soma(await linhas('Documentos por Tipo documental'))).toBe(total);
  expect(soma(await linhas('Documentos por nível de acesso'))).toBe(total);
  await expect(grafico('Documentos criados por mês')).toBeVisible();
  for (const nome of ['Documentos por fase', 'Documentos por destinação final', 'Documentos por Classe']) {
    await expect(grafico(nome)).toHaveCount(0);
  }
});

test('documento recente diz quem protocolou e abre o Detalhe', async () => {
  test.setTimeout(120_000);
  await page.goto('/');
  const [primeiro] = (await api<Lista>('GET', `/documents?departamentoId=${departamentoId}&limit=5`)).data;
  if (!primeiro) throw new Error('O departamento não tem documentos.');
  const item = page.getByRole('link', { name: new RegExp(`^${primeiro.nome}`) }).first();
  await expect(item).toContainText(`Protocolado por ${primeiro.protocoladoPor}`);
  await item.click();
  await page.waitForURL(`**/documents/${primeiro.id}`);
  await expect(page.getByRole('heading', { name: primeiro.nome }).first()).toBeVisible();
});

/**
 * A resposta real, por uma conexão nova: o `route.fetch` reusa a anterior, e a API fecha a que fica parada
 * (`ECONNRESET` quando o pedido sai no mesmo instante).
 */
const buscarDaApi = (route: Route) => route.fetch({ headers: { ...route.request().headers(), connection: 'close' } });

/** Muitas categorias, nomes que não quebram, números grandes e um autor removido. */
async function simularCasosLimite(): Promise<void> {
  await page.route(/\/dashboard\/summary/, async (route) => {
    const resposta = await buscarDaApi(route);
    const corpo = (await resposta.json()) as { data: DashboardSummaryDto };
    const totais = [98_412, 7_310, 5_200, 3_100, 900, 410, 120, 44, 12, 3];
    const nome = (i: number) => (i === 1 ? SEM_ESPACOS : `Categoria de nome comprido para ocupar mais de uma linha ${i}`);
    const extra =
      corpo.data.modoUso === MODO_USO.GED
        ? {
            totalDocumentos: 120_000,
            documentosPorDestinacaoFinal: { guardaPermanente: 1, eliminacao: 98_412 },
            itensPendentesClassificacao: 21_587,
            documentosPorClasse: totais.map((total, i) => ({ classeId: `c${i}`, codigo: `0${i}.1`, nome: nome(i), total })),
            documentosSemClasse: 4_489,
          }
        : {
            documentosPorTipoDocumental: totais.map((total, i) => ({ tipoDocumentalId: `t${i}`, nome: nome(i), total })),
            documentosSemTipoDocumental: 4_489,
          };
    await route.fulfill({ response: resposta, json: { ...corpo, data: { ...corpo.data, ...extra } } });
  });
  await page.route(/\/documents\?.*limit=5/, async (route) => {
    const resposta = await buscarDaApi(route);
    const corpo = (await resposta.json()) as { data: Lista };
    const data = corpo.data.data.map((d, i) => ({
      ...d,
      nome: i === 0 ? SEM_ESPACOS : d.nome,
      protocoladoPor: i === 0 ? null : i === 1 ? `Maria ${SEM_ESPACOS}` : d.protocoladoPor,
    }));
    await route.fulfill({ response: resposta, json: { ...corpo, data: { ...corpo.data, data } } });
  });
}

/** Os tokens da Paleta, com especificidade acima da que o Sistema emite. */
async function usarPaleta(paleta: Palette, tema: ThemeMode): Promise<void> {
  const tokens = Object.entries(deriveSemanticTokens(paleta, tema).tokens).map(([nome, valor]) => `--ged-${nome}:${valor};`);
  await page.addStyleTag({
    content: `:root:root:root:root{${tokens.join('')}} nextjs-portal{display:none!important}
      *,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}`,
  });
}

for (const modoUso of [MODO_USO.GED, MODO_USO.RED]) {
  test(`${modoUso}: casos-limite legíveis e sem rolagem lateral, com Paleta extrema nos dois Temas`, async () => {
    test.setTimeout(300_000);
    mkdirSync(VISUAL_OUT_DIR, { recursive: true });
    await passarAoModo(context, modo, modoUso);
    await simularCasosLimite();
    try {
      for (const [nome, paleta] of PALETAS) {
        for (const tema of THEME_MODES) {
          await page.evaluate((valor) => window.localStorage.setItem('theme', valor), tema);
          await page.goto('/');
          await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${tema}\\b`));
          await usarPaleta(paleta, tema);
          await expect(page.getByText(/^Outros \(3 /)).toBeVisible();
          await expect(page.getByText(/^Protocolado por usuário removido ou não registrado/)).toBeVisible();
          for (const width of LARGURAS) {
            await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
            await waitForSettledLayout(page);
            // O <main> rola por dentro: a janela cresce até caber tudo, para medir e ver os gráficos.
            await page.setViewportSize({ width, height: await fullContentHeight(page) });
            await waitForSettledLayout(page);
            const caso = `dashboard-${modoUso}--${nome}--${width}--${tema}`.toLowerCase();
            expect(await measureOverflow(page), caso).toBeNull();
            const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).include('main').analyze();
            expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
            await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `${caso}.png`), fullPage: true });
          }
        }
      }
    } finally {
      await page.unrouteAll({ behavior: 'wait' });
      await page.evaluate(() => window.localStorage.removeItem('theme'));
      await page.setViewportSize({ width: 1280, height: 900 });
    }
  });
}
