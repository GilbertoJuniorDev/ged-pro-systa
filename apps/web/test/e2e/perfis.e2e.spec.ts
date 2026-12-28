import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { MODO_USO, PERFIL_PRONTO, type AuditLogDto, type PaginatedResult, type PerfilDto, type UserDto } from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { chamarApi, pedirPelaSessao, tokenDaSessao } from './support/api';
import { hasAdminCredentials, loginAs, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { criarPerfil, removerPerfis } from './support/perfis';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { measureOverflow } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Criar, editar e remover perfis com cliques reais, por quem tem o perfil Administrador, no GED e no
 * RED, e a troca de modo que põe em vigor o que estava guardado. Precisa de um departamento. Cria uma
 * pessoa, que fica sem perfil e desativada, e perfis, que remove; devolve o Modo de uso. Faz 2 logins.
 */

test.describe.configure({ mode: 'serial' });

const HELENA = { email: 'e2e-perfis@ged.local', password: 'Perfis-e2e-2026!' };
const PREFIXO = 'Teste e2e perfil';
const CONFERENCIA = `${PREFIXO} Conferência`;
const REVISAO = `${PREFIXO} Revisão`;
const SIGILOSOS = `${PREFIXO} Sigilosos`;
const LARGURAS = [375, 768, 1024, 1440] as const;

let admin: BrowserContext;
let dela: BrowserContext | undefined;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let helenaId: string | undefined;

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });

const lista = () => page.getByRole('table', { name: 'Perfis do departamento', exact: true });
const naLista = (nome: string) => lista().getByRole('row').filter({ hasText: nome });
const janela = (titulo: string) => page.getByRole('dialog', { name: titulo, exact: true });
const caixa = (em: Locator, nome: string) => em.getByRole('checkbox', { name: nome, exact: true });

async function abrirAcoes(nome: string): Promise<void> {
  await page.getByRole('button', { name: `Ações de ${nome}`, exact: true }).click();
}

async function perfilDaApi(nome: string): Promise<PerfilDto> {
  const perfil = (await comoAdmin<readonly PerfilDto[]>('GET', '/perfis')).find((p) => p.nome === nome);
  if (!perfil) throw new Error(`O perfil ${nome} não existe na API.`);
  return perfil;
}

/** As regras do axe no conteúdo (na janela aberta, se houver) e a largura da tela, nas quatro larguras e nos dois Temas, com os prints. */
async function medir(nome: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await page.addStyleTag({
    content: `nextjs-portal, [data-sonner-toaster] { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  const conteudo = (await page.locator('[data-dialog-panel]').count()) > 0 ? '[data-dialog-panel]' : 'main';
  for (const width of LARGURAS) {
    await page.setViewportSize({ width, height: 1400 });
    for (const theme of THEME_MODES) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      const caso = `perfis-${nome}--${width}--${theme}`;
      expect(await measureOverflow(page), caso).toBeNull();
      // Fora, uma regra que o `ActionMenu` descumpre em toda tela: o motivo é descrição, não nome.
      const axe = await new AxeBuilder({ page }).include(conteudo).disableRules(['label-content-name-mismatch']).analyze();
      expect(axe.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)), caso).toEqual([]);
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `${caso}.png`) });
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(300_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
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
  await modo.ensure(MODO_USO.GED);
  await removerPerfis(comoAdmin, PREFIXO); // os que ficaram de uma execução interrompida

  const perfis = { perfilEmpresaId: PERFIL_PRONTO.ADMINISTRADOR, departamentos: [] };
  helenaId = (await comoAdmin<readonly UserDto[]>('GET', '/users')).find(({ email }) => email === HELENA.email)?.id;
  if (helenaId) {
    await comoAdmin('PATCH', `/users/${helenaId}`, perfis);
    await comoAdmin('PATCH', `/users/${helenaId}/status`, { isActive: true });
  } else {
    const pessoaFisica = { nome: 'Helena', sobrenome: 'e2e' };
    helenaId = (await comoAdmin<UserDto>('POST', '/users', { ...HELENA, ...perfis, name: 'Helena e2e', pessoaFisica })).id;
  }
  dela = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  dela.setDefaultNavigationTimeout(120_000);
  dela.setDefaultTimeout(30_000);
  page = await dela.newPage();
  await loginAs(page, HELENA.email, HELENA.password);
});

test.afterAll(async () => {
  try {
    if (helenaId) {
      await comoAdmin('PATCH', `/users/${helenaId}`, { perfilEmpresaId: null, departamentos: [] });
      await comoAdmin('PATCH', `/users/${helenaId}/status`, { isActive: false });
    }
    if (apiUrl) await removerPerfis(comoAdmin, PREFIXO);
  } finally {
    await modo?.restore();
    await dela?.close();
    await admin?.close();
  }
});

test('os endereços antigos levam a Perfis e permissões, e o menu não os mostra mais', async () => {
  test.setTimeout(180_000);
  for (const rota of ['/admin/modulos', '/admin/permissoes']) {
    await page.goto(rota);
    expect(new URL(page.url()).pathname).toBe('/admin/perfis');
    await expect(page.getByRole('heading', { level: 1, name: 'Perfis e permissões' })).toBeVisible();
  }
  await page.goto('/configuracoes');
  const itens = page.getByRole('list', { name: 'Itens de Configurações' });
  await expect(itens.getByRole('link', { name: /^Perfis e permissões/ })).toBeVisible();
  await expect(itens.getByRole('link', { name: /^(Módulos|Permissões)/ })).toHaveCount(0);
});

test('cria um perfil do departamento, com Visualizar sempre marcada, e ele aparece na matriz', async () => {
  test.setTimeout(240_000);
  await page.goto('/admin/perfis');
  await page.getByRole('button', { name: 'Novo perfil do departamento' }).click();
  const nova = janela('Novo perfil do departamento');
  await expect(caixa(nova, 'Visualizar')).toBeChecked();
  await expect(caixa(nova, 'Visualizar')).toBeDisabled();
  await expect(caixa(nova, 'Acessar sigilosos')).toBeDisabled(); // o Administrador não a tem
  await expect(nova).toContainText('Você não tem esta permissão em todos os departamentos.');
  await nova.getByLabel(/^Nome/).fill(CONFERENCIA);
  for (const nome of ['Baixar', 'Transferir e recolher', 'Aprovar exclusão']) await nova.getByText(nome, { exact: true }).click();
  await medir('novo');
  await nova.getByRole('button', { name: 'Criar perfil' }).click();
  await expect(nova).toHaveCount(0);

  await expect(naLista(CONFERENCIA)).toContainText('Ninguém');
  await expect(page.getByRole('columnheader', { name: CONFERENCIA })).toBeVisible();
  expect((await perfilDaApi(CONFERENCIA)).permissoes).toEqual(['VISUALIZAR', 'BAIXAR', 'TRANSFERIR_RECOLHER', 'APROVAR_EXCLUSAO']);
  await medir('lista-ged');
});

test('no RED, muda o que vê e salva sem perder as permissões que não aparecem', async () => {
  test.setTimeout(240_000);
  if (!dela) throw new Error('Sem sessão.');
  await passarAoModo(dela, modo, MODO_USO.RED);
  await page.goto('/admin/perfis');
  await expect(naLista(CONFERENCIA)).toBeVisible();
  for (const oculta of ['Transferir e recolher', 'Aprovar exclusão', 'Classificar']) {
    await expect(page.getByText(oculta, { exact: true })).toHaveCount(0);
  }
  await medir('lista-red');

  await abrirAcoes(CONFERENCIA);
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  const edicao = janela('Editar perfil do departamento');
  await expect(caixa(edicao, 'Aprovar exclusão')).toHaveCount(0);
  await edicao.getByLabel(/^Nome/).fill(REVISAO);
  await edicao.getByText('Baixar', { exact: true }).click();
  await edicao.getByText('Definir categoria', { exact: true }).click();
  await medir('editar-red');
  await edicao.getByRole('button', { name: 'Salvar' }).click();
  await expect(edicao).toHaveCount(0);

  await expect(naLista(REVISAO)).toBeVisible();
  expect((await perfilDaApi(REVISAO)).permissoes).toEqual(['VISUALIZAR', 'CLASSIFICAR', 'TRANSFERIR_RECOLHER', 'APROVAR_EXCLUSAO']);
});

test('não altera o Administrador, nem o que tem permissão que lhe falta, e lê o motivo', async () => {
  test.setTimeout(180_000);
  await criarPerfil(comoAdmin, { nome: SIGILOSOS, escopo: 'DEPARTAMENTO', permissoes: ['ACESSAR_SIGILOSOS'] });
  await page.goto('/admin/perfis');
  for (const [nome, motivo] of [
    ['Administrador', 'Só o Super Admin altera este perfil.'],
    [SIGILOSOS, 'Você não tem, em todos os departamentos, "Acessar sigilosos".'],
  ] as const) {
    await abrirAcoes(nome);
    for (const acao of ['Editar', 'Remover']) {
      const item = page.getByRole('menuitem', { name: acao });
      await expect(item).toBeDisabled();
      await expect(item).toHaveAccessibleDescription(motivo);
    }
    await page.keyboard.press('Escape');
  }

  // A API recusa o mesmo a quem não passa pela tela.
  if (!dela) throw new Error('Sem sessão.');
  const token = await tokenDaSessao(dela);
  for (const id of [PERFIL_PRONTO.ADMINISTRADOR, (await perfilDaApi(SIGILOSOS)).id]) {
    const resposta = await chamarApi(dela.request, `${apiUrl}/perfis/${id}`, { method: 'PATCH', token, data: { nome: 'Outro nome' } });
    expect(resposta.status()).toBe(403);
  }
});

test('antes da troca para GED, a tela diz em quais perfis as permissões guardadas passam a valer', async () => {
  test.setTimeout(240_000);
  if (!dela) throw new Error('Sem sessão.');
  await page.goto('/admin/empresa?aba=modo-uso');
  const guardadas = page.getByRole('list', { name: 'Perfis com permissões guardadas' });
  await expect(guardadas.getByRole('listitem').filter({ hasText: REVISAO })).toHaveText(
    `${REVISAO} (ninguém): "Transferir e recolher", "Aprovar exclusão"`,
  );
  await medir('troca-de-modo');
  await page.getByRole('button', { name: 'Trocar para GED' }).click();
  await expect(page.getByRole('dialog')).toContainText('As permissões do GED guardadas nos perfis passam a valer.');
  await page.getByRole('button', { name: 'Confirmar troca para GED' }).click();
  await expect(page.getByRole('listitem', { name: /^GED: / })).toContainText('Modo atual');

  await page.goto('/admin/perfis');
  await abrirAcoes(REVISAO);
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  const edicao = janela('Editar perfil do departamento');
  await expect(caixa(edicao, 'Aprovar exclusão')).toBeChecked();
  await expect(caixa(edicao, 'Transferir e recolher')).toBeChecked();
  await edicao.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0); // nada mudou: fecha sem perguntar
});

test('só remove o perfil depois que ninguém o tem, e a tela diz quantas pessoas o têm', async () => {
  test.setTimeout(180_000);
  const { id: perfilId } = await perfilDaApi(REVISAO);
  const [setor] = await comoAdmin<readonly { id: string }[]>('GET', '/departments');
  if (!setor || !helenaId) throw new Error('Cadastre um departamento antes de rodar este teste.');
  // Só para contar: a Helena passa a ter o perfil, que por isso também deixa de poder editar.
  await comoAdmin('PATCH', `/users/${helenaId}`, { departamentos: [{ departamentoId: setor.id, perfilId }] });
  await page.goto('/admin/perfis');
  await expect(naLista(REVISAO)).toContainText('1 pessoa');
  await abrirAcoes(REVISAO);
  await expect(page.getByRole('menuitem', { name: 'Editar' })).toHaveAccessibleDescription('Você tem este perfil. Peça a outra pessoa.');
  await medir('acoes');

  const recusa = await chamarApi(admin.request, `${apiUrl}/perfis/${perfilId}`, { method: 'DELETE', token: await tokenDaSessao(admin) });
  expect(recusa.status()).toBe(409);
  expect(await recusa.text()).toContain('1 pessoa tem o perfil');

  await comoAdmin('PATCH', `/users/${helenaId}`, { departamentos: [] });
  await page.goto('/admin/perfis');
  await abrirAcoes(REVISAO);
  await page.getByRole('menuitem', { name: 'Remover' }).click();
  await expect(janela('Remover perfil?')).toContainText(REVISAO);
  await janela('Remover perfil?').getByRole('button', { name: 'Remover' }).click();
  await expect(naLista(REVISAO)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('table')?.getAttribute('aria-label'))).toBe('Perfis do departamento');
});

test('a Auditoria mostra o que mudou em cada perfil', async () => {
  test.setTimeout(180_000);
  const { data } = await comoAdmin<PaginatedResult<AuditLogDto>>('GET', '/audit-logs?page=1&limit=50');
  const doTeste = data.filter(({ entidade, dadosAnteriores, dadosNovos }) =>
    entidade === 'Perfil' && JSON.stringify([dadosAnteriores, dadosNovos]).includes(REVISAO),
  );
  expect(doTeste.map(({ acao }) => acao).slice(0, 2)).toEqual(['REMOVER_PERFIL', 'ATUALIZAR_PERFIL']);
  expect(doTeste[1]?.dadosAnteriores).toMatchObject({ nome: CONFERENCIA });
  expect(doTeste[1]?.dadosNovos).toMatchObject({ nome: REVISAO });

  const tela = await admin.newPage();
  await tela.goto('/admin/audit-logs');
  await tela.getByRole('row').filter({ hasText: 'Alterou perfil' }).first().getByRole('button').click();
  const registro = tela.getByRole('dialog', { name: 'Detalhes do registro' });
  await expect(registro).toContainText(CONFERENCIA);
  await expect(registro).toContainText(REVISAO);
  await tela.screenshot({ path: path.join(VISUAL_OUT_DIR, 'perfis-auditoria--1280--light.png') });
});
