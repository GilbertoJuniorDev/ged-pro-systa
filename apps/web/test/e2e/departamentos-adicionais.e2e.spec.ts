import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import {
  MODO_USO,
  PERFIL_PRONTO,
  type ArquivoDto,
  type DepartmentListItemDto,
  type DocumentDto,
  type DossieDto,
  type PaginatedResult,
  type TipoDocumentalDto,
} from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { departamentoDaSessao, deTodosOsDepartamentos, pedirPelaSessao } from './support/api';
import { hasAdminCredentials, loginAs, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { medir as medirPagina } from './support/medir';
import { criarPerfil, darPerfis, removerPerfis } from './support/perfis';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { measureOverflow, waitForSettledLayout } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Departamentos adicionais com Leitura ou Edição, com clique e teclado reais. O Super Admin compartilha
 * um Arquivo e um Documento, e `E2E_USER_EMAIL`/`E2E_USER_PASSWORD`, com perfil só no departamento
 * adicional, vê o que cada tipo permite. A pessoa volta aos perfis que tinha; o que foi criado é removido.
 */

test.describe.configure({ mode: 'serial' });

const USUARIO = { email: process.env['E2E_USER_EMAIL'] ?? '', password: process.env['E2E_USER_PASSWORD'] ?? '' };
const PERFIL = 'E2E adicional';
const NOME = `E2E adicional ${Date.now()}`;
const ADICIONAIS = 'Departamentos adicionais com acesso';
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

let admin: BrowserContext;
let comum: BrowserContext;
let dono: Page;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
/** Onde as duas sessões estão: é o departamento adicional. */
let ativo: DepartmentListItemDto;
/** O dono do que é compartilhado. */
let outro: DepartmentListItemDto;
let tipoDocumentalId = '';
let perfilId = '';
let devolverPerfis: (() => Promise<unknown>) | undefined;
let arquivo: ArquivoDto;
let documento: DocumentDto;

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });
const deTeste = <T extends { readonly id: string }>(rota: string): Promise<readonly T[]> =>
  deTodosOsDepartamentos<T>((caminho) => comoAdmin('GET', caminho), rota, `&search=${encodeURIComponent(NOME)}`);

const janela = (onde: Page, nome: string | RegExp): Locator => onde.getByRole('dialog', { name: nome });
const tipoDe = (onde: Locator, departamento: string, tipo: string): Locator =>
  onde.getByRole('group', { name: `Tipo de acesso de ${departamento}` }).getByRole('radio', { name: tipo });
const adicionaisNoDetalhe = (onde: Page): Locator =>
  onde.locator('dt', { hasText: /^Departamentos adicionais$/ }).locator('xpath=following-sibling::dd[1]');

async function trocarDepartamento(onde: Page, nome: string): Promise<void> {
  const tarja = onde.getByRole('region', { name: 'Departamento ativo' });
  await tarja.getByRole('button', { name: 'Trocar departamento' }).click();
  await tarja.getByRole('button', { name: nome, exact: true }).click();
  await expect(tarja.getByText(nome, { exact: true })).toBeVisible();
}

async function salvar(onde: Page): Promise<void> {
  await onde.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
  await expect(onde.getByRole('dialog')).toHaveCount(0);
}

async function abrirArquivo(onde: Page): Promise<void> {
  await onde.goto(`/documents?arquivo=${arquivo.id}`);
  await expect(onde.getByRole('region', { name: 'Dados do arquivo' })).toBeVisible();
}

async function abrirDocumento(onde: Page): Promise<void> {
  await onde.goto(`/documents/${documento.id}`);
  await expect(onde.getByRole('region', { name: 'Metadados' })).toBeVisible();
}

/** Contraste, largura e alvos de toque da tela como está, nos dois Temas. */
async function medir(onde: Page, estado: string, alvo: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  const original = await onde.evaluate(() => document.documentElement.className);
  for (const width of [375, 768, 1440]) {
    await onde.setViewportSize({ width, height: 900 });
    for (const theme of THEME_MODES) {
      await onde.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      await waitForSettledLayout(onde);
      const caso = `${estado}--${width}--${theme}`;
      const foco = onde.locator(alvo).getByText(/^Departamentos adicionais/).first();
      await foco.scrollIntoViewIfNeeded();
      await onde.screenshot({ path: path.join(VISUAL_OUT_DIR, `adicionais-${caso}.png`) });
      const { violations } = await new AxeBuilder({ page: onde }).include(alvo).withRules(['color-contrast']).analyze();
      expect.soft(violations.flatMap(({ nodes }) => nodes.map(({ target }) => target)), caso).toEqual([]);
      expect.soft(await measureOverflow(onde), caso).toBeNull();
      if (width < 768) {
        for (const radio of await onde.getByRole('radio', { name: /^(Leitura|Edição)$/ }).all()) {
          expect.soft((await radio.boundingBox())?.height, caso).toBeGreaterThanOrEqual(44);
        }
      }
    }
  }
  await onde.evaluate((classes) => (document.documentElement.className = classes), original);
  await onde.setViewportSize({ width: 1280, height: 800 });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.skip(USUARIO.email === '' || USUARIO.password === '', 'E2E_USER_EMAIL/E2E_USER_PASSWORD não definidas.');
  test.setTimeout(240_000);
  admin = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  admin.setDefaultNavigationTimeout(120_000);
  dono = await admin.newPage();
  await loginAsAdmin(dono);
  const conexao = await connectApi(admin.request);
  apiUrl = conexao.url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste grava dados e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  modo = createModeSwitcher(conexao, ORIGINAL_MODE_FILE);
  await modo.restore();
  await passarAoModo(admin, modo, MODO_USO.RED);

  comum = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  comum.setDefaultNavigationTimeout(120_000);
  page = await comum.newPage();
  await loginAs(page, USUARIO.email, USUARIO.password);

  const ativoId = await departamentoDaSessao(comum);
  expect(await departamentoDaSessao(admin)).toBe(ativoId);
  const departamentos = (await comoAdmin<DepartmentListItemDto[]>('GET', '/departments')).filter((d) => d.isActive);
  const daSessao = departamentos.find(({ id }) => id === ativoId);
  const deFora = departamentos.find(({ id }) => id !== ativoId);
  const tipo = (await comoAdmin<TipoDocumentalDto[]>('GET', '/tipos-documentais'))[0];
  if (!daSessao || !deFora || !tipo) throw new Error('Este e2e precisa de dois departamentos e um Tipo documental.');
  ativo = daSessao;
  outro = deFora;
  tipoDocumentalId = tipo.id;

  await removerPerfis(comoAdmin, PERFIL);
  const perfil = await criarPerfil(comoAdmin, {
    nome: PERFIL,
    escopo: 'DEPARTAMENTO',
    permissoes: ['VISUALIZAR', 'BAIXAR', 'EDITAR_DOCUMENTOS', 'EXCLUIR', 'GERENCIAR_NIVEL_ACESSO', 'GERENCIAR_ARQUIVOS'],
  });
  perfilId = perfil.id;
  devolverPerfis = await darPerfis(comoAdmin, USUARIO.email, {
    perfilEmpresaId: null,
    departamentos: [{ departamentoId: ativo.id, perfilId: perfil.id }],
  });

  // Os dois são do outro departamento e entram compartilhados sem dizer o tipo.
  const departamentosAdicionais = [{ departamentoId: ativo.id }];
  arquivo = await comoAdmin<ArquivoDto>('POST', '/arquivos', {
    nome: `${NOME} arquivo`, departamentoId: outro.id, departamentosAdicionais,
  });
  documento = await pedirPelaSessao<DocumentDto>(admin, `${apiUrl}/documents`, {
    method: 'POST',
    multipart: {
      nome: `${NOME} documento`, origem: 'NATO_DIGITAL', tipoDocumentalId, departamentoId: outro.id,
      nivelAcesso: 'RESTRITO', fundamento: 'DADOS_PESSOAIS', 'departamentosAdicionais[0][departamentoId]': ativo.id,
      arquivo: { name: 'e2e.pdf', mimeType: 'application/pdf', buffer: PDF },
    },
  });
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  try {
    await devolverPerfis?.();
    if (apiUrl !== '') {
      await removerPerfis(comoAdmin, PERFIL);
      for (const { id } of await deTeste<DocumentDto>('/documents')) {
        await comoAdmin('DELETE', `/documents/${id}`, { motivo: 'Fim do e2e' });
      }
      for (const { id } of await deTeste<DossieDto>('/dossies')) await comoAdmin('DELETE', `/dossies/${id}`);
      for (const { id } of await deTeste<ArquivoDto>('/arquivos')) await comoAdmin('DELETE', `/arquivos/${id}`);
    }
  } finally {
    // De novo: o token da conexão do começo pode já ter vencido.
    if (modo) await createModeSwitcher(await connectApi(admin.request), ORIGINAL_MODE_FILE).restore();
    await comum?.close();
    await admin?.close();
  }
});

test('Novo Arquivo: escolhe o departamento e o tipo dele só com o teclado', async () => {
  test.setTimeout(240_000);
  const nome = `${NOME} pelo teclado`;
  await dono.goto('/documents/arquivos');
  await dono.getByRole('button', { name: 'Novo Arquivo' }).click();
  const novo = janela(dono, 'Novo Arquivo');
  await novo.getByLabel(/^Nome/).fill(nome);

  // Só recebe o foco quando os departamentos chegam; antes disso, o Enter seria do campo Nome.
  await expect(novo.getByRole('button', { name: ADICIONAIS })).toBeEnabled();
  await novo.getByRole('button', { name: ADICIONAIS }).focus();
  await dono.keyboard.press('Enter');
  await expect(dono.getByPlaceholder('Buscar departamento…')).toBeFocused();
  // Com pausa: sem ela, o navegador perde a tecla que vem logo depois de um acento.
  await dono.keyboard.type(outro.nome, { delay: 30 });
  await expect(dono.getByRole('option')).toHaveText([outro.nome]);
  await dono.keyboard.press('Enter');
  await dono.keyboard.press('Escape');

  const leitura = tipoDe(novo, outro.nome, 'Leitura');
  await expect(leitura).toBeChecked();
  await novo.getByRole('button', { name: ADICIONAIS }).focus();
  await dono.keyboard.press('Tab');
  await expect(leitura).toBeFocused();
  await dono.keyboard.press('ArrowRight');
  await expect(tipoDe(novo, outro.nome, 'Edição')).toBeChecked();
  await medir(dono, 'arquivo-novo', 'dialog');
  await novo.getByRole('button', { name: 'Criar Arquivo' }).click();
  await expect(dono.getByRole('dialog')).toHaveCount(0);

  const criado = (await deTeste<ArquivoDto>('/arquivos')).find((a) => a.nome === nome);
  expect(criado?.departamentosAdicionais).toEqual([{ departamentoId: outro.id, nome: outro.nome, tipo: 'EDICAO' }]);
});

test('Protocolar: o Documento nasce com o tipo escolhido', async () => {
  test.setTimeout(240_000);
  const nome = `${NOME} protocolado`;
  await dono.goto('/documents/upload');
  const principal = dono.getByRole('main');
  await dono.locator('input[type="file"]').setInputFiles({ name: `${nome}.pdf`, mimeType: 'application/pdf', buffer: PDF });
  await expect(principal.getByLabel(/^Nome/)).toHaveValue(nome);
  for (const [campo, opcao] of [[/^Tipo documental/, /./], [/^Origem/, 'Nato-digital'], [/^Fundamento/, 'Contém dados pessoais']] as const) {
    await principal.getByLabel(campo).click();
    await dono.locator('[popover]:popover-open').getByRole('option', { name: opcao }).first().click();
  }
  await principal.getByText('Documento avulso, sem Dossiê').click();
  await principal.getByRole('button', { name: ADICIONAIS }).click();
  await dono.getByRole('option', { name: outro.nome }).click();
  await dono.keyboard.press('Escape');
  await tipoDe(principal, outro.nome, 'Edição').click();
  await medir(dono, 'protocolar', 'main');
  await principal.getByRole('button', { name: 'Protocolar documento' }).click();
  await expect(principal.getByRole('region', { name: 'Documento protocolado' })).toBeVisible();

  // A lista não traz os departamentos adicionais; o detalhe, sim.
  const id = (await deTeste<DocumentDto>('/documents')).find((d) => d.nome === nome)?.id;
  const criado = await comoAdmin<DocumentDto>('GET', `/documents/${id}`);
  expect(criado.departamentosAdicionais).toEqual([{ departamentoId: outro.id, nome: outro.nome, tipo: 'EDICAO' }]);
});

test('Arquivo: com Leitura só se vê; com Edição se gerencia, menos o que é do dono', async () => {
  test.setTimeout(240_000);
  const acoes = page.getByRole('button', { name: `Ações de ${arquivo.nome}` });
  await abrirArquivo(page);
  await expect(adicionaisNoDetalhe(page)).toHaveText(`${ativo.nome}Leitura`);
  await expect(acoes).toHaveCount(0);

  await abrirArquivo(dono);
  await dono.getByRole('button', { name: `Ações de ${arquivo.nome}` }).click();
  await dono.getByRole('menuitem', { name: 'Editar' }).click();
  await expect(tipoDe(janela(dono, /^Editar Arquivo/), ativo.nome, 'Leitura')).toBeChecked();
  await tipoDe(janela(dono, /^Editar Arquivo/), ativo.nome, 'Edição').click();
  await salvar(dono);
  await expect(adicionaisNoDetalhe(dono)).toHaveText(`${ativo.nome}Edição`);
  await medir(dono, 'arquivo-detalhe', 'main');

  await abrirArquivo(page);
  await expect(adicionaisNoDetalhe(page)).toHaveText(`${ativo.nome}Edição`);
  await acoes.click();
  await expect(page.getByRole('menuitem')).toHaveText(['Editar', 'Encerrar']);
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  const editar = janela(page, /^Editar Arquivo/);
  await expect(editar).toContainText(`${ativo.nome}: Edição`);
  await expect(editar.getByRole('radio')).toHaveCount(0);
  await medir(page, 'arquivo-editar-pelo-adicional', 'dialog');
  await editar.getByLabel(/^Descrição/).fill('Mudado pelo departamento adicional');
  await salvar(page);
  await expect(page.getByRole('region', { name: 'Dados do arquivo' })).toContainText('Mudado pelo departamento adicional');
  await expect(adicionaisNoDetalhe(page)).toHaveText(`${ativo.nome}Edição`);
});

test('Documentos: o compartilhado está uma vez na lista de cada departamento, com o selo só no adicional', async () => {
  test.setTimeout(240_000);
  const busca = `/documents?view=documentos&q=${encodeURIComponent(documento.nome)}`;
  const linha = (onde: Page): Locator => onde.getByRole('main').locator('tbody').getByRole('row');
  const selo = `Compartilhado por ${outro.nome}`;
  const total = (onde: Page): Locator =>
    onde.getByRole('region', { name: 'Indicadores dos documentos' }).getByRole('link', { name: /^Total/ });

  for (const modoUso of [MODO_USO.RED, MODO_USO.GED]) {
    if (modo) await passarAoModo(admin, modo, modoUso);
    // A pessoa só tem perfil no adicional.
    await page.goto(busca);
    await expect(linha(page)).toHaveCount(1);
    await expect(linha(page)).toContainText(documento.nome);
    await expect(linha(page)).toContainText(selo);
    await expect(total(page)).toContainText('1');
    await medirPagina(page, 'main', `compartilhado-${modoUso.toLowerCase()}`, page.getByText(selo));
    await page.goto('/');
    await expect(page.getByRole('main').getByRole('link').filter({ hasText: documento.nome })).toContainText(selo);
    await medirPagina(page, 'main', `compartilhado-dashboard-${modoUso.toLowerCase()}`, page.getByText(selo).first());

    // Quem acessa os dois o vê uma vez em cada, e sem o selo no do dono.
    await dono.goto(busca);
    await expect(linha(dono)).toHaveCount(1);
    await expect(linha(dono)).toContainText(selo);
    await trocarDepartamento(dono, outro.nome);
    await dono.goto(busca);
    await expect(linha(dono)).toHaveCount(1);
    await expect(linha(dono)).toContainText(documento.nome);
    await expect(linha(dono)).not.toContainText('Compartilhado');
    if (modoUso === MODO_USO.GED) {
      // O que está pendente é do dono.
      const naTransferencia = (id: string) =>
        comoAdmin<PaginatedResult<DocumentDto>>(
          'GET', `/documents?departamentoId=${id}&fase=CORRENTE&soDoDono=true&search=${encodeURIComponent(documento.nome)}`,
        ).then(({ total: quantos }) => quantos);
      expect([await naTransferencia(outro.id), await naTransferencia(ativo.id)]).toEqual([1, 0]);
    }
    await trocarDepartamento(dono, ativo.nome);
  }
  if (modo) await passarAoModo(admin, modo, MODO_USO.RED);
});

test('Documento: com Leitura se vê e baixa; com Edição se edita, menos o que é do dono', async () => {
  test.setTimeout(240_000);
  const botoes = page.getByRole('group', { name: 'Ações do documento' }).getByRole('button');
  await abrirDocumento(page);
  await expect(adicionaisNoDetalhe(page)).toHaveText(`${ativo.nome}Leitura`);
  await expect(botoes).toHaveText(['Baixar']);

  await abrirDocumento(dono);
  await dono.getByRole('button', { name: 'Alterar nível de acesso' }).click();
  const nivel = janela(dono, 'Alterar nível de acesso');
  await expect(tipoDe(nivel, ativo.nome, 'Leitura')).toBeChecked();
  await tipoDe(nivel, ativo.nome, 'Edição').click();
  await medir(dono, 'documento-nivel', 'dialog');
  await salvar(dono);
  await expect(adicionaisNoDetalhe(dono)).toHaveText(`${ativo.nome}Edição`);
  await medir(dono, 'documento-detalhe', 'main');

  await abrirDocumento(page);
  await expect(botoes).toHaveText(['Baixar', 'Alterar classificação']);
  await page.getByRole('button', { name: 'Alterar classificação' }).click();
  const classificacao = janela(page, 'Alterar classificação');
  await expect(classificacao).toContainText('Só muda para quem pode editar os documentos do departamento dele.');
  await expect(classificacao.getByRole('button', { name: 'Departamento', exact: true })).toHaveCount(0);
  await expect(classificacao.getByRole('button', { name: 'Dossiê' })).toBeEnabled();

  // Num Dossiê do departamento dono, que ela não vê, o Documento fica onde está.
  const dossie = await comoAdmin<DossieDto>('POST', '/dossies', { nome: `${NOME} dossiê`, departamentoId: outro.id });
  await comoAdmin('PATCH', `/documents/${documento.id}`, { dossieId: dossie.id });
  await abrirDocumento(page);
  await page.getByRole('button', { name: 'Alterar classificação' }).click();
  await expect(classificacao.getByRole('button', { name: 'Dossiê' })).toHaveText('Dossiê a que você não tem acesso');
  await expect(classificacao.getByRole('button', { name: 'Dossiê' })).toBeDisabled();
  await expect(classificacao).toContainText('Só quem vê este dossiê pode tirar o documento dele.');
  await expect(page.locator('body')).not.toContainText(dossie.nome);
});

test('um link abre o Arquivo e o Dossiê de outro departamento, com o que se pode em cada item', async () => {
  test.setTimeout(240_000);
  // Do Arquivo compartilhado, os Dossiês ficam com o dono.
  await abrirArquivo(page);
  const doDono = page.getByText(`Os dossiês deste arquivo ficam com ${outro.nome}, o departamento dono.`);
  await expect(doDono).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('Nenhum dossiê');
  await medirPagina(page, 'main', 'link-arquivo-compartilhado', doDono);

  const soDoOutro = await comoAdmin<ArquivoDto>('POST', '/arquivos', { nome: `${NOME} só do outro`, departamentoId: outro.id });
  const dossie = await comoAdmin<DossieDto>('POST', '/dossies', {
    nome: `${NOME} guardado`, departamentoId: outro.id, arquivoId: soDoOutro.id,
  });
  const ficha = await pedirPelaSessao<DocumentDto>(admin, `${apiUrl}/documents`, {
    method: 'POST',
    multipart: {
      nome: `${NOME} ficha`, origem: 'NATO_DIGITAL', tipoDocumentalId, departamentoId: outro.id, dossieId: dossie.id,
      fundamento: 'DADOS_PESSOAIS',
      arquivo: { name: 'e2e.pdf', mimeType: 'application/pdf', buffer: PDF },
    },
  });
  const linha = (onde: Page, nome: string) => onde.getByRole('main').locator('tbody').getByRole('row').filter({ hasText: nome });

  // Sem perfil no outro, é como se não existisse.
  await page.goto(`/documents?arquivo=${soDoOutro.id}`);
  await expect(page.getByText('Arquivo não encontrado.')).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(soDoOutro.nome);

  await darPerfis(comoAdmin, USUARIO.email, {
    perfilEmpresaId: null,
    departamentos: [{ departamentoId: ativo.id, perfilId }, { departamentoId: outro.id, perfilId: PERFIL_PRONTO.CONSULTA }],
  });
  await page.goto(`/documents?arquivo=${soDoOutro.id}`);
  await expect(page.getByText(`Este arquivo é de outro departamento: ${outro.nome}.`)).toBeVisible();
  await expect(linha(page, dossie.nome)).toHaveCount(1);
  await expect(linha(page, dossie.nome).getByRole('button', { name: /^Ações de/ })).toHaveCount(0);
  await medirPagina(page, 'main', 'link-arquivo-de-outro', linha(page, dossie.nome));
  await linha(page, dossie.nome).getByRole('link').first().click();
  await expect(page.getByText(`Este dossiê é de outro departamento: ${outro.nome}.`)).toBeVisible();
  await linha(page, ficha.nome).getByRole('button', { name: `Ações de ${ficha.nome}` }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Abrir', 'Baixar']);
  await page.keyboard.press('Escape');
  await medirPagina(page, 'main', 'link-dossie-de-outro', linha(page, ficha.nome));

  // Quem o gerencia age nele dali mesmo, sem trocar de departamento.
  await dono.goto(`/documents?arquivo=${soDoOutro.id}`);
  await linha(dono, dossie.nome).getByRole('button', { name: `Ações de ${dossie.nome}` }).click();
  await expect(dono.getByRole('menuitem')).toHaveText(['Abrir', 'Editar', 'Encerrar', 'Remover']);
  await dono.getByRole('menuitem', { name: 'Editar' }).click();
  await janela(dono, 'Editar Dossiê').getByLabel(/^Descrição/).fill('Mudado pelo link');
  await salvar(dono);
  await expect(linha(dono, dossie.nome)).toContainText('Mudado pelo link');
  expect(await comoAdmin<DossieDto>('GET', `/dossies/${dossie.id}`)).toMatchObject({
    descricao: 'Mudado pelo link', departamentoId: outro.id, arquivoId: soDoOutro.id,
  });
});

test('a Auditoria diz o tipo de antes e o de depois', async () => {
  test.setTimeout(120_000);
  for (const [codigo, ato] of [['ATUALIZAR_ARQUIVO', 'Alterou Arquivo'], ['ATUALIZAR_DOCUMENTO', 'Alterou Documento']] as const) {
    await dono.goto('/admin/audit-logs');
    await dono.getByLabel('Código da ação').fill(codigo);
    await dono.getByRole('button', { name: 'Filtrar' }).click();
    const registros = dono.getByRole('table', { name: 'Registros de auditoria' }).locator('tbody').getByRole('row');
    await expect(registros.first()).toContainText(ato);
    // O último é a edição pelo departamento adicional, no Arquivo, e a entrada no Dossiê, no Documento.
    await registros.nth(1).getByRole('button').click();
    const mudanca = janela(dono, 'Detalhes do registro').getByRole('table', { name: 'Alterações' }).getByRole('row')
      .filter({ hasText: 'Departamentos adicionais' });
    await expect(mudanca.getByRole('cell')).toHaveText([
      /Departamentos adicionais$/, new RegExp(`${ativo.nome}: Leitura$`), new RegExp(`${ativo.nome}: Edição$`),
    ]);
  }
});
