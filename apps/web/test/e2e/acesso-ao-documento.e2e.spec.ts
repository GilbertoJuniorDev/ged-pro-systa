import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  MODO_USO,
  type DepartmentListItemDto,
  type DocumentDto,
  type MeResponseDto,
  type PermissaoDoDepartamento,
  type TipoDocumentalDto,
  type UserDto,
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
 * Editar, mudar de departamento e mudar o Nível de acesso de um Documento, com clique real, por quem
 * não tem perfil da empresa (`E2E_USER_EMAIL` e `E2E_USER_PASSWORD`). A pessoa recebe perfis de teste
 * em dois departamentos e volta aos que tinha no fim; os Documentos criados vão para a Lixeira.
 */

test.describe.configure({ mode: 'serial' });

const USUARIO = { email: process.env['E2E_USER_EMAIL'] ?? '', password: process.env['E2E_USER_PASSWORD'] ?? '' };
const PERFIL = 'E2E acesso';
const NOME = `E2E acesso ${Date.now()}`;
const LARGURAS = [375, 1440] as const;
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

let admin: BrowserContext;
let comum: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let ativoId = '';
let outro: { readonly id: string; readonly nome: string };
let tipoDocumentalId = '';
let devolverPerfis: (() => Promise<unknown>) | undefined;
const criados: string[] = [];
const recusados: string[] = [];

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });

async function protocolar(nome: string): Promise<DocumentDto> {
  const documento = await pedirPelaSessao<DocumentDto>(comum, `${apiUrl}/documents`, {
    method: 'POST',
    multipart: {
      nome, origem: 'NATO_DIGITAL', tipoDocumentalId, departamentoId: ativoId, fundamento: 'DADOS_PESSOAIS',
      arquivo: { name: 'e2e.pdf', mimeType: 'application/pdf', buffer: PDF },
    },
  });
  criados.push(documento.id);
  return documento;
}

async function abrir({ id, nome }: Pick<DocumentDto, 'id' | 'nome'>): Promise<void> {
  await page.goto(`/documents/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: nome, exact: true })).toBeVisible();
}

const acao = (nome: string) => page.getByRole('group', { name: 'Ações do documento' }).getByRole('button', { name: nome });
const janela = (nome: string) => page.getByRole('dialog', { name: nome });

async function escolher(campo: string, opcao: string | RegExp): Promise<void> {
  await page.getByRole('dialog').getByRole('button', { name: campo, exact: true }).click();
  await page.getByRole('option', { name: opcao }).click();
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
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `acesso-${caso}.png`) });
      const { violations } = await new AxeBuilder({ page }).include('dialog').withRules(['color-contrast']).analyze();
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
  await passarAoModo(admin, modo, MODO_USO.RED);

  comum = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  comum.setDefaultNavigationTimeout(120_000);
  page = await comum.newPage();
  await loginAs(page, USUARIO.email, USUARIO.password);
  ativoId = await departamentoDaSessao(comum);

  const departamentos = (await comoAdmin<DepartmentListItemDto[]>('GET', '/departments')).filter((d) => d.id !== ativoId);
  const destino = departamentos[0];
  const tipo = (await comoAdmin<TipoDocumentalDto[]>('GET', '/tipos-documentais'))[0];
  if (!destino || !tipo) throw new Error('Este e2e precisa de dois departamentos e um Tipo documental.');
  outro = destino;
  tipoDocumentalId = tipo.id;

  await removerPerfis(comoAdmin, PERFIL);
  const perfil = (nome: string, permissoes: PermissaoDoDepartamento[]) =>
    criarPerfil(comoAdmin, { nome: `${PERFIL} ${nome}`, escopo: 'DEPARTAMENTO', permissoes });
  const daqui = await perfil('gestão', ['VISUALIZAR', 'PROTOCOLAR', 'EDITAR_DOCUMENTOS', 'GERENCIAR_NIVEL_ACESSO']);
  const deLa = await perfil('protocolo', ['VISUALIZAR', 'PROTOCOLAR']);
  devolverPerfis = await darPerfis(comoAdmin, USUARIO.email, {
    perfilEmpresaId: null,
    departamentos: [{ departamentoId: ativoId, perfilId: daqui.id }, { departamentoId: outro.id, perfilId: deLa.id }],
  });
  page.on('response', (resposta) => {
    if (resposta.url().startsWith(apiUrl) && resposta.status() === 403) recusados.push(resposta.url());
  });
});

test.afterAll(async () => {
  try {
    await devolverPerfis?.();
    if (apiUrl !== '') await removerPerfis(comoAdmin, PERFIL);
    for (const id of criados) {
      await comoAdmin('DELETE', `/documents/${id}`, { motivo: 'Fim do e2e' });
    }
  } finally {
    // De novo: o token da conexão do começo pode já ter vencido.
    if (modo) await createModeSwitcher(await connectApi(admin.request), ORIGINAL_MODE_FILE).restore();
    await comum?.close();
    await admin?.close();
  }
});

test('muda o documento para um departamento em que a pessoa só protocola', async () => {
  test.setTimeout(180_000);
  const documento = await protocolar(`${NOME} mudança`);
  await abrir(documento);

  await acao('Alterar classificação').click();
  await escolher('Departamento', outro.nome);
  await expect(janela('Alterar classificação')).toContainText('O documento sai de');
  await medir('mudar-de-departamento');
  await janela('Alterar classificação').getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Lá ela vê, mas não edita nem baixa.
  await expect(page.getByRole('main')).toContainText(outro.nome);
  await expect(page.getByRole('group', { name: 'Ações do documento' }).getByRole('button')).toHaveCount(0);
});

test('torna Sigiloso dizendo antes quem vai poder abrir', async () => {
  test.setTimeout(180_000);
  const documento = await protocolar(`${NOME} sigilo`);
  const usuarios = await comoAdmin<UserDto[]>('GET', '/users');
  const colega = usuarios.find(({ email, isActive, superAdmin }) => isActive && !superAdmin && email !== USUARIO.email);
  if (!colega) throw new Error('Este e2e precisa de outro usuário ativo que não seja Super Admin.');
  await abrir(documento);

  await acao('Alterar nível de acesso').click();
  await escolher('Restrito', 'Sigiloso');
  await expect(janela('Alterar nível de acesso')).toContainText('Só você vai poder abrir este documento.');
  await expect(janela('Alterar nível de acesso')).toContainText(
    'A liberação inclui baixar o documento, mesmo sem a permissão “Baixar”.',
  );
  await escolher('Usuários com acesso', `${colega.name} (${colega.email})`);
  await page.keyboard.press('Escape');
  await expect(janela('Alterar nível de acesso')).toContainText('Vão poder abrir este documento: você e ');
  // Vem o de antes, e pode mudar com o nível.
  const fundamento = janela('Alterar nível de acesso').getByLabel(/^Fundamento/);
  await expect(fundamento).toHaveText('Contém dados pessoais');
  await fundamento.click();
  await page.getByRole('option', { name: 'Outro', exact: true }).click();
  await janela('Alterar nível de acesso').getByRole('button', { name: 'Salvar' }).click();
  await expect(janela('Alterar nível de acesso')).toContainText('Descreva o Fundamento');
  await janela('Alterar nível de acesso').getByLabel(/^Qual Fundamento/).fill('Apuração interna em curso');
  await medir('sigiloso');
  await janela('Alterar nível de acesso').getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await abrir(documento);
  await expect(page.getByRole('main')).toContainText('Sigiloso');
  await expect(page.getByRole('main')).toContainText('Também visível para');
  await expect(page.getByRole('main')).toContainText('Outro: Apuração interna em curso');
  await expect(acao('Alterar nível de acesso')).toBeVisible();

  // A limpeza é do Super Admin, que não abre um Sigiloso para o qual não foi liberado.
  await pedirPelaSessao(comum, `${apiUrl}/documents/${documento.id}`, { method: 'PATCH', data: { nivelAcesso: 'RESTRITO', fundamento: 'DADOS_PESSOAIS' } });
});

test('a liberação de um Sigiloso inclui baixar, e só ele: a pessoa não tem "Baixar" no departamento', async () => {
  test.setTimeout(180_000);
  const pessoa = (await comoAdmin<UserDto[]>('GET', '/users')).find(({ email }) => email === USUARIO.email);
  if (!pessoa) throw new Error(`Usuário ${USUARIO.email} não encontrado.`);
  const nome = `${NOME} liberado`;
  const documento = await pedirPelaSessao<DocumentDto>(admin, `${apiUrl}/documents`, {
    method: 'POST',
    multipart: {
      nome, origem: 'NATO_DIGITAL', tipoDocumentalId, departamentoId: outro.id,
      nivelAcesso: 'SIGILOSO', fundamento: 'DADOS_PESSOAIS', 'accessUserIds[0]': pessoa.id,
      arquivo: { name: 'liberado.pdf', mimeType: 'application/pdf', buffer: PDF },
    },
  });
  criados.push(documento.id);
  await abrir(documento);
  await expect(page.getByRole('group', { name: 'Ações do documento' }).getByRole('button')).toHaveText(['Baixar']);
  const [download] = await Promise.all([page.waitForEvent('download'), acao('Baixar').click()]);
  expect(download.suggestedFilename()).toBe('liberado.pdf');

  // A liberação passa a outra pessoa.
  const eu = await comoAdmin<MeResponseDto>('GET', '/auth/me');
  await comoAdmin('PATCH', `/documents/${documento.id}`, { accessUserIds: [eu.sub] });
  await page.reload();
  await expect(page.getByText('Documento não encontrado')).toBeVisible();
});

test('num documento sem departamento, o autor age com o perfil no Departamento ativo', async () => {
  test.setTimeout(180_000);
  const documento = await protocolar(`${NOME} sem departamento`);
  await deixarSemDepartamento(documento.id);
  await abrir(documento);

  await acao('Alterar classificação').click();
  await expect(janela('Alterar classificação')).toContainText('está sem departamento');
  await escolher('Departamento', outro.nome);
  await janela('Alterar classificação').getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('main')).toContainText(outro.nome);
});

test('nenhuma dessas telas pede à API o que a pessoa não pode ler', () => {
  expect(recusados).toEqual([]);
});
