import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { PERFIL_PRONTO, type CodigoPermissao, type CriarPerfilInput, type UserDto } from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { chamarApi, pedirPelaSessao, tokenDaSessao } from './support/api';
import { hasAdminCredentials, loginAs, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { criarPerfil, removerPerfis } from './support/perfis';
import { connectApi } from './support/visual-api';
import { measureOverflow } from './support/visual-layout';
import { VISUAL_OUT_DIR } from './support/visual-state';

/**
 * O que cada permissão da empresa abre, com cliques reais, na tela e na API. A mesma pessoa troca de
 * perfil a cada parte: só gerencia departamentos, só troca o Modo de uso (que não é trocado), é
 * Administrador. Cria os perfis de que precisa e os remove no fim; cria duas pessoas e as deixa sem
 * perfil e desativadas. Faz 4 logins, 3 da mesma pessoa.
 */

test.describe.configure({ mode: 'serial' });

const DORA = { email: 'e2e-departamentos@ged.local', password: 'Departamentos-e2e-2026!' };
const TITO = { email: 'e2e-sigilosos@ged.local', password: 'Sigilosos-e2e-2026!' };
const SETOR = 'Teste e2e Zeladoria';
const PREFIXO = 'Teste e2e só';
const LARGURAS = [375, 768, 1024, 1440] as const;

let admin: BrowserContext;
let dela: BrowserContext | undefined;
let page: Page;
let apiUrl = '';
const criados: string[] = [];

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });

async function removerSetor(): Promise<void> {
  const setores = await comoAdmin<readonly { id: string; nome: string }[]>('GET', '/departments');
  for (const { id } of setores.filter(({ nome }) => nome.startsWith(SETOR))) await comoAdmin('DELETE', `/departments/${id}`);
}

interface Perfis {
  readonly perfilEmpresaId: string | null;
  readonly departamentos: readonly { departamentoId: string; perfilId: string }[];
}

/** Cadastra a pessoa, ou reativa a que ficou de outra execução, com estes perfis. */
async function pessoaCom(quem: typeof DORA, nome: string, seus: Perfis): Promise<void> {
  const existente = (await comoAdmin<readonly UserDto[]>('GET', '/users')).find(({ email }) => email === quem.email);
  if (existente) {
    await comoAdmin('PATCH', `/users/${existente.id}`, seus);
    await comoAdmin('PATCH', `/users/${existente.id}/status`, { isActive: true });
    criados.push(existente.id);
    return;
  }
  const pessoaFisica = { nome, sobrenome: 'e2e' };
  criados.push((await comoAdmin<UserDto>('POST', '/users', { ...quem, ...seus, name: `${nome} e2e`, pessoaFisica })).id);
}

/** Um perfil só com esta permissão; no departamento, Visualizar vem sempre junto. */
async function perfilSoCom(permissao: CodigoPermissao, escopo: CriarPerfilInput['escopo'] = 'EMPRESA'): Promise<string> {
  return (await criarPerfil(comoAdmin, { nome: `${PREFIXO} ${permissao}`, escopo, permissoes: [permissao] })).id;
}

/** Uma sessão nova da Dora, com o perfil da empresa pedido e nenhum departamento. */
async function entrarCom(perfilEmpresaId: string): Promise<void> {
  await pessoaCom(DORA, 'Dora', { perfilEmpresaId, departamentos: [] });
  await dela?.close();
  dela = await admin.browser()?.newContext({ viewport: { width: 1280, height: 800 } });
  if (!dela) throw new Error('O navegador fechou.');
  dela.setDefaultNavigationTimeout(120_000);
  dela.setDefaultTimeout(30_000);
  page = await dela.newPage();
}

async function entrarSemDepartamento(): Promise<void> {
  await page.goto('/login');
  await page.fill('[data-testid="email"]', DORA.email);
  await page.fill('[data-testid="password"]', DORA.password);
  await page.click('[data-testid="submit"]');
  await expect(page.getByText(/Você não tem perfil em nenhum departamento ativo/)).toBeVisible({ timeout: 120_000 });
}

const itensDeConfiguracoes = () => page.getByRole('list', { name: 'Itens de Configurações' });

/** Contraste e largura da tela como está, nas quatro larguras e nos dois Temas, com os prints. */
async function medir(nome: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await page.addStyleTag({
    content: `nextjs-portal, [data-sonner-toaster] { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  for (const width of LARGURAS) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of THEME_MODES) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      const caso = `permissao-da-empresa-${nome}--${width}--${theme}`;
      expect(await measureOverflow(page), caso).toBeNull();
      const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `${caso}.png`) });
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(240_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  admin = await browser.newContext();
  admin.setDefaultNavigationTimeout(120_000);
  await loginAsAdmin(await admin.newPage());
  apiUrl = (await connectApi(admin.request)).url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste cria um usuário e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  await removerSetor();
  await removerPerfis(comoAdmin, PREFIXO); // os que ficaram de uma execução interrompida
});

test.afterAll(async () => {
  try {
    if (apiUrl) await removerSetor();
    for (const id of new Set(criados)) await comoAdmin('PATCH', `/users/${id}/status`, { isActive: false });
    if (apiUrl) await removerPerfis(comoAdmin, PREFIXO);
  } finally {
    await dela?.close();
    await admin?.close();
  }
});

test('quem só gerencia departamentos entra sem nenhum, abre as Configurações e só vê o que é seu', async () => {
  test.setTimeout(240_000);
  await entrarCom(await perfilSoCom('GERENCIAR_DEPARTAMENTOS'));
  await entrarSemDepartamento();
  await medir('selecao');
  await page.getByRole('link', { name: 'Abrir Configurações' }).click();

  const itens = itensDeConfiguracoes().getByRole('heading', { level: 2 });
  await expect(itens).toHaveText(['Departamentos', 'Sobre'], { timeout: 120_000 });
  await medir('configuracoes');
});

test('essa pessoa cadastra e remove um departamento', async () => {
  test.setTimeout(180_000);
  await itensDeConfiguracoes().getByRole('link', { name: /^Departamentos/ }).click();
  await page.getByRole('button', { name: 'Novo Departamento' }).click();
  const janela = page.getByRole('dialog', { name: 'Novo Departamento' });
  await janela.getByLabel('Nome').fill(SETOR);
  await janela.getByLabel('Sigla').fill('e2ezel');
  await janela.getByRole('button', { name: 'Criar Departamento' }).click();
  await expect(janela).toHaveCount(0);

  const linha = page.getByRole('row').filter({ hasText: SETOR });
  await expect(linha).toContainText('E2EZEL');
  await linha.getByRole('button', { name: /^Ações de / }).click();
  await page.getByRole('menuitem', { name: 'Remover' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remover' }).click();
  await expect(linha).toHaveCount(0);
});

test('ela não abre as outras partes, na tela nem na API, e continua lendo o que preenche formulários', async () => {
  test.setTimeout(240_000);
  if (!dela) throw new Error('Sem sessão: o primeiro teste não entrou.');
  const { request } = dela;
  for (const rota of ['/admin/users', '/admin/perfis', '/admin/empresa', '/admin/aparencia', '/admin/enderecamento', '/admin/logs']) {
    await page.goto(rota);
    expect([rota, new URL(page.url()).pathname]).toEqual([rota, '/selecionar-departamento']);
  }

  const token = await tokenDaSessao(dela);
  const status = async (rota: string) => (await chamarApi(request, apiUrl + rota, { method: 'GET', token })).status();
  for (const rota of ['/users', '/perfis', '/company', '/admin/appearance/system', '/subscription', '/error-logs']) {
    expect([rota, await status(rota)]).toEqual([rota, 403]);
  }
  for (const rota of ['/departments', '/classes', '/enderecamentos', '/tipos-documentais']) {
    expect([rota, await status(rota)]).toEqual([rota, 200]);
  }
});

test('quem só troca o Modo de uso vê só essa parte da tela da empresa', async () => {
  test.setTimeout(240_000);
  await entrarCom(await perfilSoCom('TROCAR_MODO_USO'));
  await entrarSemDepartamento();
  await page.getByRole('link', { name: 'Abrir Configurações' }).click();
  const itens = itensDeConfiguracoes().getByRole('heading', { level: 2 });
  await expect(itens).toHaveText(['Empresa e modo de uso', 'Sobre'], { timeout: 120_000 });

  const recusas: string[] = [];
  page.on('response', (r) => {
    if (r.status() === 403) recusas.push(r.url());
  });
  await itensDeConfiguracoes().getByRole('link', { name: /^Empresa e modo de uso/ }).click();
  await expect(page.getByRole('list', { name: 'Modos de uso' })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText('Dados da empresa', { exact: true })).toHaveCount(0);
  await medir('modo-de-uso');
  expect(recusas).toEqual([]);
});

test('o Administrador desativa quem acessa sigilosos, mas não reativa nem exclui, e lê o motivo', async () => {
  test.setTimeout(240_000);
  const perfilId = await perfilSoCom('ACESSAR_SIGILOSOS', 'DEPARTAMENTO');
  const [setor] = await comoAdmin<readonly { id: string }[]>('GET', '/departments');
  if (!setor) throw new Error('Cadastre um departamento antes de rodar este teste.');
  await pessoaCom(TITO, 'Tito', { perfilEmpresaId: null, departamentos: [{ departamentoId: setor.id, perfilId }] });
  await entrarCom(PERFIL_PRONTO.ADMINISTRADOR);
  await loginAs(page, DORA.email, DORA.password);

  await page.goto('/admin/users');
  const acoes = page.getByRole('row').filter({ hasText: TITO.email }).getByRole('button', { name: /^Ações de / });
  await acoes.click();
  await expect(page.getByRole('menuitem', { name: /^Excluir usuário/ })).toBeDisabled();
  await page.getByRole('menuitem', { name: /^Desativar usuário/ }).click();
  await expect(page.getByRole('row').filter({ hasText: TITO.email })).toContainText('Inativo');
  await acoes.click();
  const motivo = /Só age nesta conta quem tem as permissões dela\. Você não tem "Acessar sigilosos"\./;
  for (const nome of [/^Ativar usuário/, /^Excluir usuário/]) {
    const item = page.getByRole('menuitem', { name: nome });
    await expect(item).toBeDisabled();
    await expect(page.getByRole('menu')).toContainText(motivo);
  }
  await medir('acoes-da-conta');
  if (!(await page.getByRole('menu').isVisible())) await acoes.click(); // mudar a largura fecha o menu
  await page.getByRole('menuitem', { name: 'Ver detalhes' }).click();
  await page.getByRole('button', { name: 'Credenciais' }).click();
  await expect(page.getByRole('button', { name: 'Ativar', exact: true })).toBeDisabled();
  await expect(page.getByText(motivo)).toBeVisible();
  await medir('credenciais');
});
