import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import {
  MODO_USO,
  type DocumentDto,
  type ModoUso,
  type PermissaoDoDepartamento,
  type TipoDocumentalDto,
} from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { departamentoDaSessao, pedirPelaSessao } from './support/api';
import { hasAdminCredentials, loginAs, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { criarPerfil, darPerfis, removerPerfis } from './support/perfis';
import { deixarSemDepartamento } from './support/sem-departamento';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { measureOverflow, waitForSettledLayout } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Definir categoria, excluir, restaurar, transferir e decidir exclusões, cada um com a sua permissão, em
 * RED e GED, com clique real, por quem não tem perfil da empresa (`E2E_USER_EMAIL` e `E2E_USER_PASSWORD`).
 * A pessoa recebe um perfil de teste por vez e volta aos que tinha; os Documentos criados vão para a Lixeira.
 */

test.describe.configure({ mode: 'serial' });

const USUARIO = { email: process.env['E2E_USER_EMAIL'] ?? '', password: process.env['E2E_USER_PASSWORD'] ?? '' };
const PERFIL = 'E2E gestão';
const NOME = `E2E gestão ${Date.now()}`;
const LARGURAS = [375, 768, 1024, 1440] as const;
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

let admin: BrowserContext;
let comum: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let ativoId = '';
let tipoDocumentalId = '';
let devolverPerfis: (() => Promise<unknown>) | undefined;
const criados: string[] = [];

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });

async function protocolar(quem: BrowserContext, nome: string, campos: Record<string, string> = {}): Promise<DocumentDto> {
  const documento = await pedirPelaSessao<DocumentDto>(quem, `${apiUrl}/documents`, {
    method: 'POST',
    multipart: {
      nome: `${NOME} ${nome}`, origem: 'NATO_DIGITAL', tipoDocumentalId, departamentoId: ativoId,
      ...(campos.nivelAcesso !== 'PUBLICO' && { fundamento: 'DADOS_PESSOAIS' }), ...campos,
      arquivo: { name: 'e2e.pdf', mimeType: 'application/pdf', buffer: PDF },
    },
  });
  criados.push(documento.id);
  return documento;
}

/** Sem departamento, só sendo Público a pessoa comum vê o Documento de outra. */
async function publicoSemDepartamento(nome: string): Promise<DocumentDto> {
  const documento = await protocolar(admin, nome, { nivelAcesso: 'PUBLICO' });
  await deixarSemDepartamento(documento.id);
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

const acoes = (): Locator => page.getByRole('group', { name: 'Ações do documento' });
const janela = (nome: string): Locator => page.getByRole('dialog', { name: nome });
const linha = (nome: string): Locator => page.getByRole('row').filter({ hasText: nome });

async function abrir({ id, nome }: Pick<DocumentDto, 'id' | 'nome'>): Promise<void> {
  await page.goto(`/documents/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: nome, exact: true })).toBeVisible();
}

async function excluir(menu: string, titulo: string, confirmar: string): Promise<void> {
  await acoes().getByRole('button', { name: /^Ações de/ }).click();
  await page.getByRole('menuitem', { name: menu }).click();
  await janela(titulo).getByRole('textbox').fill('Protocolado por erro');
  await janela(titulo).getByRole('button', { name: confirmar }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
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
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `gestao-${caso}.png`) });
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
  const tipo = (await comoAdmin<TipoDocumentalDto[]>('GET', '/tipos-documentais'))[0];
  if (!tipo) throw new Error('Este e2e precisa de um Tipo documental.');
  tipoDocumentalId = tipo.id;
  await removerPerfis(comoAdmin, PERFIL);
  await passarAo(MODO_USO.RED);
});

test.afterAll(async () => {
  try {
    await devolverPerfis?.();
    if (apiUrl !== '') await removerPerfis(comoAdmin, PERFIL);
    if (criados.length > 0) await passarAoModo(admin, modo, MODO_USO.RED);
    for (const id of criados) {
      await comoAdmin('DELETE', `/documents/${id}`, { motivo: 'Fim do e2e' }).catch((erro: unknown) => {
        // 404: o teste já o excluiu.
        if (!String(erro).includes(': 404 ')) throw erro;
      });
    }
  } finally {
    if (modo) await createModeSwitcher(await connectApi(admin.request), ORIGINAL_MODE_FILE).restore();
    await comum?.close();
    await admin?.close();
  }
});

test('RED: quem só classifica define a categoria, e mais nada', async () => {
  test.setTimeout(240_000);
  const documento = await protocolar(admin, 'categoria');
  await poder(['CLASSIFICAR']);
  await abrir(documento);
  await expect(acoes().getByRole('button')).toHaveText(['Definir categoria']);

  await acoes().getByRole('button', { name: 'Definir categoria' }).click();
  const dialogo = janela('Definir categoria');
  await expect(dialogo.getByRole('button', { name: 'Dossiê', exact: true })).toBeDisabled();
  await expect(dialogo.getByRole('button', { name: 'Departamento', exact: true })).toHaveCount(0);
  await medir('definir-categoria');
  await dialogo.getByRole('button', { name: 'Categoria', exact: true }).click();
  const categoria = (await page.getByRole('option').last().innerText()).trim();
  await page.getByRole('option').last().click();
  await dialogo.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Metadados' })).toContainText(categoria);
});

test('RED: excluir é direto e não abre a Lixeira; gerenciar a Lixeira restaura só o que a pessoa pode', async () => {
  test.setTimeout(300_000);
  const daqui = await protocolar(admin, 'lixeira');
  const publico = await publicoSemDepartamento('público');
  await comoAdmin('DELETE', `/documents/${publico.id}`, { motivo: 'Duplicado' });

  await poder(['EXCLUIR']);
  await abrir(daqui);
  await excluir('Excluir', 'Excluir documento?', 'Excluir');
  await page.goto('/documents');
  await expect(page.getByPlaceholder(/^Buscar/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Lixeira' })).toHaveCount(0);
  await page.goto('/documents/lixeira');
  await expect(page.getByRole('main')).toContainText(/não tem permissão/i);

  await poder(['GERENCIAR_LIXEIRA']);
  await page.goto('/documents/lixeira');
  await expect(linha(publico.nome)).toContainText('Você não pode restaurar este documento.');
  await expect(linha(publico.nome).getByRole('button')).toHaveCount(0);
  await medir('lixeira');
  await linha(daqui.nome).getByRole('button', { name: `Restaurar: ${daqui.nome}` }).click();
  await janela('Restaurar documento?').getByRole('button', { name: 'Restaurar documento' }).click();
  await expect(linha(daqui.nome)).toHaveCount(0);
  await expect(linha(publico.nome)).toBeVisible();
});

test('GED: excluir é um pedido; ninguém decide o próprio, nem o que não está ao seu alcance', async () => {
  test.setTimeout(300_000);
  // Ainda no RED, que protocola sem Classe.
  const meu = await protocolar(admin, 'pedido meu');
  const deOutro = await protocolar(admin, 'pedido de outro');
  const publico = await publicoSemDepartamento('pedido público');
  await passarAo(MODO_USO.GED);
  for (const { id } of [deOutro, publico]) await comoAdmin('POST', `/documents/${id}/pedido-exclusao`, { motivo: 'Duplicado' });

  await poder(['EXCLUIR', 'APROVAR_EXCLUSAO']);
  await abrir(meu);
  await excluir('Pedir exclusão', 'Pedir exclusão do documento?', 'Pedir exclusão');

  await page.goto('/documents/exclusoes-pendentes');
  await expect(linha(meu.nome)).toContainText('Seu pedido: outro usuário decide');
  await expect(linha(publico.nome)).toContainText('Você não pode decidir este pedido.');
  for (const { nome } of [meu, publico]) await expect(linha(nome).getByRole('button')).toHaveCount(0);
  await medir('exclusoes-pendentes');
  await linha(deOutro.nome).getByRole('button', { name: `Ações de ${deOutro.nome}` }).click();
  await page.getByRole('menuitem', { name: 'Aprovar' }).click();
  await janela('Aprovar exclusão?').getByRole('button', { name: 'Aprovar exclusão' }).click();
  await expect(linha(deOutro.nome)).toHaveCount(0);
});

test('GED: Transferências só existe para quem transfere', async () => {
  test.setTimeout(240_000);
  const barra = page.getByRole('navigation', { name: 'Principal' });
  const menu = barra.getByRole('link', { name: 'Transferências' });
  await poder(['EDITAR_DOCUMENTOS', 'CLASSIFICAR']);
  await page.goto('/documents/transferencias');
  await expect(page.getByText('Você não tem permissão para transferir documentos.')).toBeVisible();
  await barra.getByRole('button', { name: 'Expandir Gestão documental' }).click();
  await expect(barra.getByRole('link', { name: 'Classificar documentos' })).toBeVisible();
  await expect(menu).toHaveCount(0);
  await medir('transferencias-sem-permissao');

  await poder(['TRANSFERIR_RECOLHER']);
  await page.goto('/documents/transferencias');
  await expect(menu).toBeVisible();
  await expect(page.getByRole('button', { name: /^Transferir: / }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Classificar/ })).toHaveCount(0);
  await medir('transferencias');
});
