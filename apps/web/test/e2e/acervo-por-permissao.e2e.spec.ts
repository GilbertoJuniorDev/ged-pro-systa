import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import {
  MODO_USO,
  type ArquivoDto,
  type ClasseDto,
  type DepartmentDto,
  type DocumentDto,
  type DossieDto,
  type MeResponseDto,
  type ModoUso,
  type PermissaoDoDepartamento,
  type TipoDocumentalDto,
} from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { chamarApi, departamentoDaSessao, pedirPelaSessao, tokenDaSessao } from './support/api';
import { hasAdminCredentials, loginAs, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { criarPerfil, darPerfis, removerPerfis } from './support/perfis';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { measureOverflow, waitForSettledLayout } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Arquivos e Dossiês por quem não tem perfil da empresa (`E2E_USER_EMAIL` e `E2E_USER_PASSWORD`), com
 * clique real, em RED e GED: gerenciar, classificar e mudar o Nível de acesso, cada um com a sua
 * permissão, e o que se vê de um Dossiê que guarda Documentos que a pessoa não abre. A pessoa recebe um
 * perfil de teste por vez e volta aos que tinha; o que foi criado é removido no fim.
 */

test.describe.configure({ mode: 'serial' });

const USUARIO = { email: process.env['E2E_USER_EMAIL'] ?? '', password: process.env['E2E_USER_PASSWORD'] ?? '' };
const PERFIL = 'E2E acervo';
const NOME = `E2E acervo ${Date.now()}`;
const LARGURAS = [375, 768, 1024, 1440] as const;
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

let admin: BrowserContext;
let comum: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let ativoId = '';
let outroId = '';
let adminId = '';
let tipoDocumentalId = '';
let devolverPerfis: (() => Promise<unknown>) | undefined;
const documentos: string[] = [];
const dossies: string[] = [];
const arquivos: string[] = [];

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });

async function criarDossie(nome: string, campos: Record<string, unknown> = {}): Promise<DossieDto> {
  const dossie = await comoAdmin<DossieDto>('POST', '/dossies', {
    nome: `${NOME} ${nome}`, departamentoId: ativoId, ...campos,
  });
  dossies.push(dossie.id);
  return dossie;
}

async function guardar(nome: string, dossie: DossieDto, campos: Record<string, string> = {}): Promise<DocumentDto> {
  const documento = await pedirPelaSessao<DocumentDto>(admin, `${apiUrl}/documents`, {
    method: 'POST',
    multipart: {
      nome: `${NOME} ${nome}`, origem: 'NATO_DIGITAL', tipoDocumentalId, departamentoId: dossie.departamentoId,
      dossieId: dossie.id, fundamento: 'DADOS_PESSOAIS', ...campos,
      arquivo: { name: 'e2e.pdf', mimeType: 'application/pdf', buffer: PDF },
    },
  });
  documentos.push(documento.id);
  return documento;
}

/** A pessoa comum passa a poder só isto no Departamento ativo. */
async function poder(permissoes: readonly PermissaoDoDepartamento[]): Promise<void> {
  const perfil = await criarPerfil(comoAdmin, {
    nome: `${PERFIL} ${Date.now()}`, escopo: 'DEPARTAMENTO', permissoes: ['VISUALIZAR', ...permissoes],
  });
  const devolver = await darPerfis(comoAdmin, USUARIO.email, {
    perfilEmpresaId: null,
    departamentos: [{ departamentoId: ativoId, perfilId: perfil.id }],
  });
  devolverPerfis ??= devolver;
}

async function passarAo(modoUso: ModoUso): Promise<void> {
  await passarAoModo(admin, modo, modoUso);
  await passarAoModo(comum, undefined, modoUso);
}

const janela = (nome: string | RegExp): Locator => page.getByRole('dialog', { name: nome });
const linha = (nome: string): Locator => page.getByRole('row').filter({ hasText: nome });
const campo = (onde: Locator, nome: string): Locator => onde.getByRole('button', { name: nome, exact: true });

async function buscar(rota: string, nome: string): Promise<void> {
  // Antes de a lista vir, o campo pode ser só o HTML do servidor, e o que se escreve nele se perde.
  // Sai da tela anterior antes de esperar: um pedido dela ainda em curso contaria como a lista da nova.
  await page.goto('about:blank');
  const carregada = page.waitForResponse((r) => r.url().startsWith(apiUrl) && /\/(arquivos|dossies|documents)\?/.test(r.url()));
  await page.goto(rota);
  await carregada;
  // A linha já pode estar na lista sem a busca: quando esta chega, a tabela recarrega e fecha o menu que
  // estiver aberto. Só se segue com a resposta da busca.
  const buscada = page.waitForResponse((r) => /\/(arquivos|dossies|documents)\?.*search=/.test(r.url()));
  await page.getByPlaceholder(/^Buscar/).fill(nome);
  await buscada;
  await expect(linha(nome)).toHaveCount(1);
}

/** Abre o menu da linha e confere tudo o que ele oferece. */
async function menu(nome: string, itens: readonly string[]): Promise<void> {
  await linha(nome).getByRole('button', { name: `Ações de ${nome}` }).click();
  await expect(page.getByRole('menuitem')).toHaveText([...itens]);
}

const escolherNoMenu = (item: string): Promise<void> => page.getByRole('menuitem', { name: item }).click();

async function confirmar(titulo: string, botao: string): Promise<void> {
  await janela(titulo).getByRole('button', { name: botao }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function escolher(dialogo: Locator, rotulo: string, opcao: string | RegExp): Promise<void> {
  await campo(dialogo, rotulo).click();
  await page.getByRole('option', { name: opcao }).first().click();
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
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `acervo-${caso}.png`) });
      const alvo = (await page.getByRole('dialog').count()) > 0 ? 'dialog' : 'main';
      const { violations } = await new AxeBuilder({ page }).include(alvo).withRules(['color-contrast']).analyze();
      expect.soft(violations.flatMap(({ nodes }) => nodes.map(({ target }) => target)), caso).toEqual([]);
      expect.soft(await measureOverflow(page), caso).toBeNull();
    }
  }
  await page.evaluate((classes) => (document.documentElement.className = classes), original);
  await page.setViewportSize({ width: 1280, height: 800 });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.skip(USUARIO.email === '' || USUARIO.password === '', 'E2E_USER_EMAIL/E2E_USER_PASSWORD não definidas.');
  test.setTimeout(240_000);
  admin = await browser.newContext();
  admin.setDefaultNavigationTimeout(120_000);
  await loginAsAdmin(await admin.newPage());
  const conexao = await connectApi(admin.request);
  apiUrl = conexao.url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste grava dados e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  modo = createModeSwitcher(conexao, ORIGINAL_MODE_FILE);
  await modo.restore();

  comum = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  comum.setDefaultNavigationTimeout(120_000);
  page = await comum.newPage();
  await loginAs(page, USUARIO.email, USUARIO.password);
  ativoId = await departamentoDaSessao(comum);
  const outro = (await comoAdmin<DepartmentDto[]>('GET', '/departments')).find(({ id, isActive }) => isActive && id !== ativoId);
  const tipo = (await comoAdmin<TipoDocumentalDto[]>('GET', '/tipos-documentais'))[0];
  if (!tipo || !outro) throw new Error('Este e2e precisa de um Tipo documental e de dois departamentos.');
  tipoDocumentalId = tipo.id;
  outroId = outro.id;
  adminId = (await comoAdmin<MeResponseDto>('GET', '/auth/me')).sub;
  await removerPerfis(comoAdmin, PERFIL);
  await passarAo(MODO_USO.RED);
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  try {
    await devolverPerfis?.();
    if (apiUrl !== '') await removerPerfis(comoAdmin, PERFIL);
    if (documentos.length > 0) await passarAoModo(admin, modo, MODO_USO.RED);
    const remover = async (rota: string, data?: unknown): Promise<void> => {
      await comoAdmin('DELETE', rota, data).catch((erro: unknown) => {
        // 404: o teste já o removeu.
        if (!String(erro).includes(': 404 ')) throw erro;
      });
    };
    for (const id of documentos) await remover(`/documents/${id}`, { motivo: 'Fim do e2e' });
    for (const id of dossies) await remover(`/dossies/${id}`);
    for (const id of arquivos) await remover(`/arquivos/${id}`);
  } finally {
    if (modo) await createModeSwitcher(await connectApi(admin.request), ORIGINAL_MODE_FILE).restore();
    await comum?.close();
    await admin?.close();
  }
});

test('RED: quem gerencia os Dossiês vê o Sigiloso, conta só o que abre e não o remove com o que não vê', async () => {
  test.setTimeout(300_000);
  const misto = await criarDossie('misto');
  const aberto = await guardar('visível', misto);
  const fechado = await guardar('fechado', misto, { nivelAcesso: 'SIGILOSO', 'accessUserIds[0]': adminId });
  const sigiloso = await criarDossie('sigiloso', { nivelAcesso: 'SIGILOSO' });
  await poder(['GERENCIAR_DOSSIES']);

  await buscar('/documents?view=dossies', sigiloso.nome);
  await menu(sigiloso.nome, ['Abrir', 'Editar', 'Encerrar', 'Remover']);
  await page.keyboard.press('Escape');

  await buscar('/documents?view=dossies', misto.nome);
  await expect(linha(misto.nome).getByRole('cell', { name: '1', exact: true })).toBeVisible();
  await menu(misto.nome, ['Abrir', 'Editar', 'Encerrar', 'Remover']);
  await escolherNoMenu('Remover');
  await janela('Remover dossiê?').getByRole('button', { name: 'Remover' }).click();
  await expect(page.getByText('Este Dossiê guarda itens que você não pode excluir')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.goto(`/documents?dossie=${misto.id}`);
  await expect(linha(aberto.nome)).toBeVisible();
  await expect(page.getByText(/^1 documento · Página/)).toBeVisible();
  await expect(page.getByText(fechado.nome)).toHaveCount(0);
  expect((await comoAdmin<DossieDto>('GET', `/dossies/${misto.id}`)).documentsCount).toBe(2);
});

test('RED: na edição, o que a pessoa não pode mudar fica só para leitura', async () => {
  test.setTimeout(240_000);
  const dossie = await criarDossie('edição');
  await poder(['GERENCIAR_DOSSIES']);
  await buscar('/documents?view=dossies', dossie.nome);
  await menu(dossie.nome, ['Abrir', 'Editar', 'Encerrar', 'Remover']);
  await escolherNoMenu('Editar');
  const dialogo = janela('Editar Dossiê');
  await expect(dialogo.getByText('Só quem gerencia o nível de acesso no departamento pode mudá-lo.')).toBeVisible();
  await expect(campo(dialogo, 'Nível de acesso')).toHaveCount(0);
  await expect(campo(dialogo, 'Categoria (opcional)')).toHaveCount(0);
  await medir('dossie-editar-so-gerencia');
  await dialogo.getByLabel(/^Nome/).fill(`${dossie.nome} novo`);
  await dialogo.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(linha(`${dossie.nome} novo`)).toBeVisible();
});

test('RED: gerenciar os Arquivos cria, encerra, reabre e remove, e não mexe nos Dossiês', async () => {
  test.setTimeout(300_000);
  const dossie = await criarDossie('dos outros');
  await poder(['GERENCIAR_ARQUIVOS']);
  await page.goto('/documents?view=dossies');
  await expect(page.getByRole('button', { name: 'Novo Dossiê' })).toHaveCount(0);
  await buscar('/documents?view=dossies', dossie.nome);
  await expect(linha(dossie.nome).getByRole('button', { name: /^Ações de/ })).toHaveCount(0);

  const nome = `${NOME} arquivo`;
  await page.goto('/documents/arquivos');
  await page.getByRole('button', { name: 'Novo Arquivo' }).click();
  const novo = janela('Novo Arquivo');
  await novo.getByLabel(/^Nome/).fill(nome);
  await expect(campo(novo, 'Nível de acesso')).toHaveCount(0);
  await campo(novo, 'Departamentos adicionais com acesso').click();
  await expect(page.getByRole('option').first()).toBeVisible();
  await page.getByRole('option').first().click();
  await page.keyboard.press('Escape');
  await medir('arquivo-novo-sem-nivel');
  await novo.getByRole('button', { name: 'Criar Arquivo' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await buscar('/documents/arquivos', nome);
  const criado = (await comoAdmin<{ data: ArquivoDto[] }>('GET', `/arquivos?departamentoId=${ativoId}&search=${encodeURIComponent(nome)}`)).data[0];
  expect(criado).toMatchObject({ departamentoId: ativoId, nivelAcesso: 'RESTRITO', departamentosAdicionais: [{ tipo: 'LEITURA' }] });
  if (criado) arquivos.push(criado.id);

  await menu(nome, ['Abrir', 'Editar', 'Encerrar', 'Remover']);
  await escolherNoMenu('Encerrar');
  await confirmar('Encerrar arquivo?', 'Encerrar');
  await expect(linha(nome)).toContainText('Encerrado');
  await menu(nome, ['Abrir', 'Reabrir', 'Remover']);
  await escolherNoMenu('Reabrir');
  await janela('Reabrir arquivo?').getByLabel('Motivo da reabertura').fill('Teste automatizado');
  await confirmar('Reabrir arquivo?', 'Reabrir');
  await expect(linha(nome)).toContainText('Aberto');
  await menu(nome, ['Abrir', 'Editar', 'Encerrar', 'Remover']);
  await escolherNoMenu('Remover');
  await confirmar('Remover arquivo?', 'Remover');
  await expect(linha(nome)).toHaveCount(0);
});

test('RED: de um departamento em que a pessoa não tem perfil, é como se não existisse', async () => {
  const doOutro = await criarDossie('de outro departamento', { departamentoId: outroId });
  await poder(['GERENCIAR_DOSSIES', 'GERENCIAR_ARQUIVOS', 'CLASSIFICAR', 'GERENCIAR_NIVEL_ACESSO']);
  const lista = await chamarApi(comum.request, `${apiUrl}/dossies?departamentoId=${outroId}`, {
    method: 'GET', token: await tokenDaSessao(comum),
  });
  expect(lista.status()).toBe(403);

  const respostas: string[] = [];
  for (const id of [doOutro.id, '00000000-0000-4000-8000-000000000000']) {
    await page.goto(`/documents?dossie=${id}`);
    const main = page.getByRole('main');
    await expect(main).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(main).not.toContainText(doOutro.nome);
    respostas.push(await main.innerText());
  }
  expect(respostas[0]).toBe(respostas[1]);
});

test('GED: quem só classifica troca a Classe, e quem só muda o Nível o eleva com o que há dentro', async () => {
  test.setTimeout(300_000);
  const dossie = await criarDossie('GED'); // ainda no RED, que aceita Dossiê sem Classe
  const dentro = await guardar('dentro', dossie);
  await passarAo(MODO_USO.GED);

  await poder(['CLASSIFICAR']);
  await buscar('/documents?view=dossies', dossie.nome);
  await expect(linha(dossie.nome).getByRole('button', { name: `Classificar: ${dossie.nome}` })).toBeVisible();
  await menu(dossie.nome, ['Abrir', 'Editar']);
  await escolherNoMenu('Editar');
  const dialogo = janela('Editar Dossiê');
  await expect(dialogo.getByRole('textbox')).toHaveCount(0);
  await medir('dossie-editar-so-classifica');
  const classe = (await comoAdmin<ClasseDto[]>('GET', '/classes')).find(({ codigo }) => codigo === '010.1');
  if (!classe) throw new Error('Este e2e precisa da Classe 010.1.');
  await escolher(dialogo, 'Classe', /^010\.1 /);
  await dialogo.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(linha(dossie.nome)).toContainText('010.1');

  await poder(['GERENCIAR_NIVEL_ACESSO']);
  await buscar('/documents?view=dossies', dossie.nome);
  await expect(linha(dossie.nome).getByRole('button', { name: /^Classificar/ })).toHaveCount(0);
  await menu(dossie.nome, ['Abrir', 'Editar']);
  await escolherNoMenu('Editar');
  await escolher(dialogo, 'Nível de acesso', 'Sigiloso');
  await medir('dossie-editar-so-nivel');
  await dialogo.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // O Dossiê continua na lista; o Documento, agora Sigiloso, sai dela e da contagem.
  await expect(linha(dossie.nome).getByRole('cell', { name: '0', exact: true })).toBeVisible();
  expect(await comoAdmin<DossieDto>('GET', `/dossies/${dossie.id}`)).toMatchObject({ nivelAcesso: 'SIGILOSO', classeId: classe.id });
  expect(await comoAdmin<DocumentDto>('GET', `/documents/${dentro.id}`)).toMatchObject({
    nivelAcesso: 'SIGILOSO', fundamento: 'DADOS_PESSOAIS',
  });
});
