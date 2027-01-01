import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { MODO_USO, type DocumentDto, type DossieDto, type MeResponseDto, type NivelAcesso, type PaginatedResult } from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { departamentoDaSessao, deTodosOsDepartamentos, pedirPelaSessao } from './support/api';
import { criarPerfil, darPerfis, removerPerfis } from './support/perfis';
import { hasAdminCredentials, loginAs, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { measureOverflow, waitForSettledLayout } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Detalhe do Documento com clique real: trilha, exclusão nos dois modos (desfeita no fim), janelas do
 * ciclo de vida e o que vê quem não é do departamento (`E2E_USER_EMAIL` e `E2E_USER_PASSWORD`): por
 * instantes um Documento Público de fora vira Restrito, e volta; e ele fica com um perfil que só
 * visualiza, até o fim do teste. Os estados que os dados de exemplo
 * não têm são trocados na resposta da API, só para medir e gravar os prints. O departamento da sessão
 * precisa de um Documento em Dossiê dentro de um Arquivo e de um avulso sem Classe; e a instância, de
 * um Documento Público e de um Dossiê fora dos departamentos do usuário comum.
 */

test.describe.configure({ mode: 'serial' });

const USUARIO = { email: process.env['E2E_USER_EMAIL'] ?? '', password: process.env['E2E_USER_PASSWORD'] ?? '' };
const LARGURAS = [375, 768, 1024, 1440] as const;
const MOTIVO = 'Teste e2e do Detalhe';
const PERFIL = 'E2E detalhe';

let context: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let emDossie: DocumentDto;
let avulso: DocumentDto;
let foiExcluido = false;
let fechado: DocumentDto | undefined;
let devolverPerfis: (() => Promise<unknown>) | undefined;

const pedir = <T>(caminho: string, { metodo = 'GET', data }: { readonly metodo?: string; readonly data?: object } = {}): Promise<T> =>
  pedirPelaSessao<T>(context, apiUrl + caminho, { method: metodo, data });

const pedirPerfis = <T>(metodo: string, rota: string, data?: unknown): Promise<T> =>
  pedir<T>(rota, { metodo, data: data as object | undefined });

async function mudarNivel({ id, exigeCadastro, destaque }: DocumentDto, nivelAcesso: NivelAcesso): Promise<void> {
  const doNivel = nivelAcesso === 'PUBLICO' ? { exigeCadastro, destaque } : { fundamento: 'DADOS_PESSOAIS' };
  await pedir(`/documents/${id}`, { metodo: 'PATCH', data: { nivelAcesso, ...doNivel } });
}

function obrigatorio<T>(item: T | undefined, oque: string): T {
  if (item === undefined) throw new Error(`Faltam dados para este e2e: ${oque}.`);
  return item;
}

const titulo = (tela: Page, documento: Pick<DocumentDto, 'nome'>) =>
  tela.getByRole('heading', { level: 1, name: documento.nome, exact: true });
const trilha = (tela: Page) => tela.getByRole('navigation', { name: 'Trilha de navegação' });
const acoes = (tela: Page) => tela.getByRole('group', { name: 'Ações do documento' }).getByRole('button');
const ciclo = (tela: Page) => tela.getByRole('region', { name: 'Ciclo de vida' });
const aviso = (texto: string) => page.locator('[data-sonner-toast]').filter({ hasText: texto }).first();

async function abrir(tela: Page, documento: Pick<DocumentDto, 'id' | 'nome'>): Promise<void> {
  await tela.goto(`/documents/${documento.id}`);
  await expect(titulo(tela, documento)).toBeVisible();
  await waitForSettledLayout(tela);
}

async function escolherNoMenu(acao: string): Promise<void> {
  await page.getByRole('button', { name: /^Ações de / }).click();
  await page.getByRole('menuitem', { name: acao }).click();
}

/** Troca os campos do Documento na resposta da API até `fim`. */
async function simular(tela: Page, id: string, campos: Partial<DocumentDto>): Promise<() => Promise<void>> {
  const rota = `${apiUrl}/documents/${id}`;
  await tela.route(rota, async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as { data: DocumentDto };
    return route.fulfill({ response, json: { ...json, data: { ...json.data, ...campos } } });
  });
  return () => tela.unroute(rota);
}

/** Contraste e largura da tela como está, com os prints. Volta à largura de trabalho. */
async function medir(tela: Page, estado: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  const estilo = await tela.addStyleTag({
    content: `nextjs-portal, [data-sonner-toaster] { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  const original = await tela.evaluate(() => document.documentElement.className);
  for (const width of LARGURAS) {
    await tela.setViewportSize({ width, height: 1900 });
    for (const theme of THEME_MODES) {
      await tela.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      await waitForSettledLayout(tela);
      const caso = `${estado}--${width}--${theme}`;
      await tela.screenshot({ path: path.join(VISUAL_OUT_DIR, `detalhe-${caso}.png`) });
      const { violations } = await new AxeBuilder({ page: tela }).include('main').withRules(['color-contrast']).analyze();
      expect.soft(violations.flatMap(({ nodes }) => nodes.map(({ target }) => target)), caso).toEqual([]);
      expect.soft(await measureOverflow(tela), caso).toBeNull();
    }
  }
  await tela.evaluate((classes) => (document.documentElement.className = classes), original);
  await estilo.evaluate((no) => (no as Element).remove());
  await tela.setViewportSize({ width: 1280, height: 800 });
}

async function entrarComoUsuarioComum(browser: Browser): Promise<BrowserContext> {
  const comum = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  comum.setDefaultNavigationTimeout(120_000);
  await loginAs(await comum.newPage(), USUARIO.email, USUARIO.password);
  return comum;
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(240_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultNavigationTimeout(120_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  const conexao = await connectApi(context.request);
  apiUrl = conexao.url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste grava dados e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  modo = createModeSwitcher(conexao, ORIGINAL_MODE_FILE);
  await modo.restore();
  await passarAoModo(context, modo, MODO_USO.GED);
  const doDepartamento = `departamentoId=${await departamentoDaSessao(context)}&limit=100`;
  const { data } = await pedir<PaginatedResult<DocumentDto>>(`/documents?${doDepartamento}`);
  const { data: dossies } = await pedir<PaginatedResult<DossieDto>>(`/dossies?${doDepartamento}`);
  const emArquivo = new Set(dossies.filter((d) => d.arquivoId !== null).map((d) => d.id));
  emDossie = obrigatorio(
    data.find((d) => d.dossieId !== null && emArquivo.has(d.dossieId) && d.temporalidadeId),
    'um Documento em Dossiê dentro de um Arquivo, com Temporalidade',
  );
  avulso = obrigatorio(
    data.find((d) => d.dossieId === null && d.classe === null && !d.exclusaoPendente),
    'um Documento avulso sem Classe',
  );
});

test.afterAll(async () => {
  try {
    if (fechado) await mudarNivel(fechado, 'PUBLICO');
    await devolverPerfis?.();
    if (apiUrl !== '') await removerPerfis(pedirPerfis, PERFIL);
    if (foiExcluido) await pedir(`/documents/${avulso.id}/restaurar`, { metodo: 'POST' });
  } finally {
    await modo?.restore();
    await context?.close();
  }
});

test('GED: a trilha leva ao Dossiê e ao Arquivo do documento', async () => {
  test.setTimeout(180_000);
  const dossie = await pedir<DossieDto>(`/dossies/${emDossie.dossieId ?? ''}`);
  await abrir(page, emDossie);
  await expect(ciclo(page).locator('[aria-current="step"]')).toContainText('Corrente');
  await expect(ciclo(page)).toContainText('Desde');
  await trilha(page).getByRole('link', { name: dossie.nome }).click();
  await page.waitForURL((url) => url.searchParams.get('dossie') === dossie.id);
  await expect(page.getByRole('row').filter({ hasText: emDossie.nome })).toBeVisible();

  await page.goBack();
  await trilha(page).getByRole('link').nth(2).click();
  await page.waitForURL((url) => url.searchParams.get('arquivo') === dossie.arquivoId && !url.searchParams.has('dossie'));
  await expect(page.getByRole('region', { name: 'Dados do arquivo' })).toBeVisible();
});

test('GED: transferir e classificar abrem a confirmação, e o foco volta ao botão', async () => {
  test.setTimeout(120_000);
  for (const [documento, botao, nome] of [
    [emDossie, 'Transferir', 'Transferir documento?'],
    [avulso, 'Classificar', 'Classificar documento'],
  ] as const) {
    await abrir(page, documento);
    const gatilho = ciclo(page).getByRole('button', { name: botao });
    await gatilho.click();
    await page.getByRole('dialog', { name: nome }).getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(gatilho).toBeFocused();
  }
  await expect(ciclo(page)).toContainText('Este documento não tem Classe');
});

test('GED: pede a exclusão pelo menu, vê o pedido na tela e desiste dele', async () => {
  test.setTimeout(120_000);
  await abrir(page, avulso);
  await escolherNoMenu('Pedir exclusão');
  const janela = page.getByRole('dialog', { name: 'Pedir exclusão do documento?' });
  await janela.getByLabel('Motivo da exclusão').fill(MOTIVO);
  await janela.getByRole('button', { name: 'Pedir exclusão' }).click();
  await expect(page.getByRole('main')).toContainText(`Motivo: ${MOTIVO}`);
  await expect(page.getByRole('button', { name: /^Ações de / })).toHaveCount(0);
  await medir(page, 'ged-exclusao-pendente');

  await page.getByRole('button', { name: 'Cancelar pedido de exclusão' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar pedido' }).click();
  await expect(page.getByText('Exclusão pendente')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Ações de / })).toBeVisible();
});

test('GED: os estados do ciclo de vida que os dados de exemplo não têm', async () => {
  test.setTimeout(300_000);
  const nome = 'Contrato de prestação de serviços continuados de limpeza, conservação e jardinagem das unidades';
  const estados: Readonly<Record<string, Partial<DocumentDto>>> = {
    apto: { vencimentoCorrente: '2026-03-01', aptoTransferencia: true },
    aguardando: {
      nome, fase: 'INTERMEDIARIA', faseDesde: '2020-03-10', vencimentoCorrente: '2020-03-01',
      vencimentoIntermediario: '2021-03-10', aguardandoDestinacao: true, aptoTransferencia: false, vencido: true, validade: '2024-01-31',
      departamentosAdicionais: [], nivelAcesso: 'SIGILOSO', fundamento: 'OUTRO', fundamentoTexto: nome, arquivoNome: `${nome.replaceAll(' ', '_')}_versao_final.docx`,
      arquivoMimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
    permanente: {
      fase: 'PERMANENTE', faseDesde: '2026-05-01', destinacao: 'GUARDA_PERMANENTE', aptoTransferencia: false,
      vencimentoIntermediario: null,
    },
  };
  for (const [estado, campos] of Object.entries(estados)) {
    const fim = await simular(page, emDossie.id, campos);
    await abrir(page, { id: emDossie.id, nome: campos.nome ?? emDossie.nome });
    await medir(page, `ged-${estado}`);
    await fim();
  }
});

test('RED: mostra a Situação e exclui pelo menu; o endereço antigo diz que não achou', async () => {
  test.setTimeout(240_000);
  await passarAoModo(context, modo, MODO_USO.RED);
  await abrir(page, avulso);
  await expect(ciclo(page)).toHaveCount(0);
  await expect(page.getByRole('main')).toContainText('Situação');
  await escolherNoMenu('Excluir');
  const janela = page.getByRole('dialog', { name: 'Excluir documento?' });
  await janela.getByLabel('Motivo da exclusão').fill(MOTIVO);
  foiExcluido = true;
  await janela.getByRole('button', { name: 'Excluir' }).click();
  await expect(aviso('Documento enviado para a Lixeira')).toBeVisible();
  await page.waitForURL((url) => url.pathname === '/documents');

  for (const id of [avulso.id, 'nao-e-um-id']) {
    await page.goto(`/documents/${id}`);
    await expect(page.getByText('Documento não encontrado.')).toBeVisible();
  }
  await medir(page, 'nao-encontrado');
  await pedir(`/documents/${avulso.id}/restaurar`, { metodo: 'POST' });
  foiExcluido = false;
  await abrir(page, avulso);
});

test('usuário comum: vê o que é Público em outro departamento, sem poder alterar nem saber o Dossiê', async ({ browser }) => {
  test.skip(USUARIO.email === '', 'Requer E2E_USER_EMAIL e E2E_USER_PASSWORD no ambiente');
  test.setTimeout(240_000);
  await passarAoModo(context, modo, MODO_USO.GED);
  const comum = await entrarComoUsuarioComum(browser);
  try {
    const tela = await comum.newPage();
    const { departamentos } = await pedirPelaSessao<MeResponseDto>(comum, `${apiUrl}/auth/me`, { method: 'GET' });
    const fora = ({ departamentoId }: { departamentoId: string | null }) =>
      departamentoId !== null && !departamentos.some(({ id }) => id === departamentoId);
    const documentos = await deTodosOsDepartamentos<DocumentDto>(pedir, '/documents');
    const dossies = await deTodosOsDepartamentos<DossieDto>(pedir, '/dossies');
    const publico = obrigatorio(documentos.find((d) => fora(d) && d.nivelAcesso === 'PUBLICO'), 'um Documento Público de fora');
    const dossie = obrigatorio(dossies.find(fora), 'um Dossiê de fora');

    // O Dossiê é de verdade: quem recusa dizer o nome dele é a API.
    const fim = await simular(tela, publico.id, { dossieId: dossie.id });
    await abrir(tela, publico);
    await expect(acoes(tela)).toHaveText(['Baixar']);
    await expect(ciclo(tela).getByRole('button')).toHaveCount(0);
    await expect(tela.getByRole('main')).toContainText('Em um Dossiê a que você não tem acesso');
    await expect(tela.getByRole('main')).not.toContainText(dossie.nome);
    const { departamentoNome } = await pedir<DocumentDto>(`/documents/${publico.id}`);
    await expect(tela.getByRole('region', { name: 'Metadados' })).toContainText(departamentoNome ?? 'sem nome');
    await medir(tela, 'ged-outro-departamento');
    await fim();

    // Deixa de ser Público: o mesmo endereço não abre mais, nem diz o nome.
    await mudarNivel(publico, 'RESTRITO');
    fechado = publico;
    await tela.goto(`/documents/${publico.id}`);
    await expect(tela.getByText('Documento não encontrado.')).toBeVisible();
    await expect(tela.getByRole('main')).not.toContainText(publico.nome);
  } finally {
    await comum.close();
  }
});

test('usuário comum: com perfil que só visualiza, abre o Restrito do departamento e não vê Baixar', async ({ browser }) => {
  test.skip(USUARIO.email === '', 'Requer E2E_USER_EMAIL e E2E_USER_PASSWORD no ambiente');
  test.setTimeout(240_000);
  const departamentoId = await departamentoDaSessao(context);
  const { data } = await pedir<PaginatedResult<DocumentDto>>(`/documents?departamentoId=${departamentoId}&nivelAcesso=RESTRITO`);
  const restrito = obrigatorio(data[0], 'um Documento Restrito do departamento');
  const { id: perfilId } = await criarPerfil(pedirPerfis, {
    nome: `${PERFIL} ${Date.now()}`,
    descricao: null,
    escopo: 'DEPARTAMENTO',
    permissoes: ['VISUALIZAR'],
  });
  devolverPerfis = await darPerfis(pedirPerfis, USUARIO.email, {
    perfilEmpresaId: null,
    departamentos: [{ departamentoId, perfilId }],
  });
  const comum = await entrarComoUsuarioComum(browser);
  try {
    const tela = await comum.newPage();
    await tela.goto(`/documents?view=documentos&q=${encodeURIComponent(restrito.nome)}`);
    const linha = tela.getByRole('row').filter({ hasText: restrito.numeroProtocolo });
    await expect(linha.getByRole('link', { name: `Abrir: ${restrito.nome}` })).toBeVisible();
    await expect(linha.getByRole('button', { name: /^(Ações de|Baixar)/ })).toHaveCount(0);

    for (const modoUso of [MODO_USO.GED, MODO_USO.RED]) {
      await passarAoModo(context, modo, modoUso);
      await abrir(tela, restrito);
      await expect(tela.getByRole('button', { name: 'Baixar' })).toHaveCount(0);
      await medir(tela, `${modoUso.toLowerCase()}-so-visualiza`);
    }

    // Volta a ter "Baixar": o botão aparece na mesma sessão.
    await devolverPerfis();
    devolverPerfis = undefined;
    await abrir(tela, restrito);
    await expect(tela.getByRole('button', { name: 'Baixar' })).toBeVisible();
  } finally {
    await comum.close();
  }
});
