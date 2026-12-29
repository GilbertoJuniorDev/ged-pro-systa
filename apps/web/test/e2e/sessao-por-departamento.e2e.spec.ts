import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { PERFIL_PRONTO, type DepartmentDto, type PerfisDoUsuarioInput, type UserDto } from '@ged/types';

import { pedirPelaSessao } from './support/api';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';

/**
 * A mesma pessoa com um perfil em cada departamento, com cliques reais: o que ela vê muda ao trocar,
 * e a mudança do perfil aparece sem novo login. Depois, uma instância com 300 departamentos: entrar,
 * trocar e navegar com um cookie do mesmo tamanho. Cria os departamentos de que precisa e os remove
 * no fim; cria duas pessoas e as deixa sem perfil e desativadas. Faz 3 logins.
 */

test.describe.configure({ mode: 'serial' });

const SARA = { email: 'e2e-sessao@ged.local', password: 'Sessao-e2e-2026!' };
const TEO = { email: 'e2e-trezentos@ged.local', password: 'Trezentos-e2e-2026!' };
const PREFIXO = 'Teste e2e Sessão';
const QUANTOS = 300;

let admin: BrowserContext;
let apiUrl = '';
let dela: BrowserContext | undefined;
let page: Page;
const pessoas: string[] = [];

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });

const criarSetor = (nome: string, sigla: string): Promise<DepartmentDto> =>
  comoAdmin<DepartmentDto>('POST', '/departments', { nome: `${PREFIXO} ${nome}`, sigla });

async function removerSetores(): Promise<void> {
  const setores = await comoAdmin<readonly DepartmentDto[]>('GET', '/departments');
  for (const { id } of setores.filter(({ nome }) => nome.startsWith(PREFIXO))) {
    await comoAdmin('DELETE', `/departments/${id}`);
  }
}

/** Cadastra a pessoa, ou reativa a que ficou de outra execução, com estes perfis. */
async function pessoaCom(quem: typeof SARA, nome: string, perfis: PerfisDoUsuarioInput): Promise<string> {
  const existente = (await comoAdmin<readonly UserDto[]>('GET', '/users')).find(({ email }) => email === quem.email);
  if (existente) {
    await comoAdmin('PATCH', `/users/${existente.id}`, perfis);
    await comoAdmin('PATCH', `/users/${existente.id}/status`, { isActive: true });
    pessoas.push(existente.id);
    return existente.id;
  }
  const pessoaFisica = { nome, sobrenome: 'e2e' };
  const { id } = await comoAdmin<UserDto>('POST', '/users', { ...quem, ...perfis, name: `${nome} e2e`, pessoaFisica });
  pessoas.push(id);
  return id;
}

async function abrirNavegador(): Promise<void> {
  await dela?.close();
  dela = await admin.browser()?.newContext({ viewport: { width: 1280, height: 800 } });
  if (!dela) throw new Error('O navegador fechou.');
  dela.setDefaultNavigationTimeout(120_000);
  page = await dela.newPage();
}

async function entrar({ email, password }: typeof SARA): Promise<void> {
  await page.goto('/login');
  await page.fill('[data-testid="email"]', email);
  await page.fill('[data-testid="password"]', password);
  await page.click('[data-testid="submit"]');
  await expect(page).toHaveURL(/\/selecionar-departamento$/, { timeout: 60_000 });
}

const cartao = (nome: string) =>
  page.getByRole('list', { name: 'Departamentos' }).getByRole('button', { name: `${PREFIXO} ${nome}`, exact: true });
const tarja = () => page.getByRole('region', { name: 'Departamento ativo' });

async function escolher(nome: string): Promise<void> {
  await cartao(nome).click();
  await expect(tarja()).toContainText(`${PREFIXO} ${nome}`, { timeout: 60_000 });
}

async function trocarPara(nome: string): Promise<void> {
  await tarja().getByRole('button', { name: 'Trocar departamento' }).click();
  await cartao(nome).click();
  await expect(tarja()).toContainText(`${PREFIXO} ${nome}`);
}

const protocolar = () => page.getByRole('main').getByRole('link', { name: 'Protocolar' });
const lixeira = () => page.getByRole('main').getByRole('link', { name: 'Lixeira' });
const protocoloNoMenu = () =>
  page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Protocolo', exact: true }).filter({ visible: true });

/** O que o navegador manda em todo pedido: os cookies da sessão, com o nome. */
async function tamanhoDoCookie(): Promise<number> {
  const cookies = (await dela?.cookies()) ?? [];
  return cookies.reduce((total, { name, value }) => total + name.length + value.length + 3, 0);
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(240_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  admin = await browser.newContext();
  admin.setDefaultNavigationTimeout(120_000);
  await loginAsAdmin(await admin.newPage());
  apiUrl = (await connectApi(admin.request)).url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste cria departamentos e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  await removerSetores(); // os que ficaram de uma execução interrompida
});

test.afterAll(async () => {
  test.setTimeout(240_000);
  try {
    for (const id of new Set(pessoas)) {
      await comoAdmin('PATCH', `/users/${id}`, { perfilEmpresaId: null, departamentos: [] });
      await comoAdmin('PATCH', `/users/${id}/status`, { isActive: false });
    }
    if (apiUrl) await removerSetores();
  } finally {
    await dela?.close();
    await admin?.close();
  }
});

test('com um perfil em cada departamento, as ações mudam na troca e quando o perfil muda, sem novo login', async () => {
  test.setTimeout(360_000);
  const compras = await criarSetor('Compras', 'TSC');
  const obras = await criarSetor('Obras', 'TSO');
  const frota = await criarSetor('Frota', 'TSF');
  const com = (perfilNasObras: string | null) => ({
    perfilEmpresaId: null,
    departamentos: [
      { departamentoId: compras.id, perfilId: PERFIL_PRONTO.GESTOR_DOCUMENTAL },
      { departamentoId: frota.id, perfilId: PERFIL_PRONTO.CONSULTA },
      ...(perfilNasObras ? [{ departamentoId: obras.id, perfilId: perfilNasObras }] : []),
    ],
  });
  const sara = await pessoaCom(SARA, 'Sara', com(PERFIL_PRONTO.CONSULTA));

  await abrirNavegador();
  await entrar(SARA);
  await escolher('Compras');
  await page.goto('/documents?view=documentos');
  await expect(protocolar()).toBeVisible();
  await expect(lixeira()).toBeVisible();
  await expect(protocoloNoMenu()).toBeVisible();

  await trocarPara('Obras');
  await expect(protocolar()).toHaveCount(0);
  await expect(lixeira()).toHaveCount(0);
  await expect(protocoloNoMenu()).toHaveCount(0);
  await expect(page.getByRole('main')).toBeVisible();

  await trocarPara('Compras');
  await expect(protocolar()).toBeVisible();
  await trocarPara('Obras');
  await expect(protocolar()).toHaveCount(0);

  // A partir daqui a tela fica parada: nenhum clique, nenhuma recarga.
  await comoAdmin('PATCH', `/users/${sara}`, com(PERFIL_PRONTO.PROTOCOLISTA));
  await expect(protocolar()).toBeVisible({ timeout: 60_000 });
  await expect(protocoloNoMenu()).toBeVisible();
  await expect(lixeira()).toHaveCount(0); // quem protocola exclui, mas não gerencia a Lixeira

  await comoAdmin('PATCH', `/users/${sara}`, com(null));
  await expect(page).toHaveURL(/\/selecionar-departamento$/, { timeout: 60_000 });
  await expect(cartao('Compras')).toBeVisible();
  await expect(cartao('Obras')).toHaveCount(0);
});

test(`com ${QUANTOS} departamentos, entra, troca e navega com um cookie do mesmo tamanho`, async () => {
  test.setTimeout(600_000);
  const antes = await tamanhoDoCookie();
  for (let i = 1; i <= QUANTOS; i += 1) {
    const numero = String(i).padStart(3, '0');
    await criarSetor(`Unidade ${numero}`, `T${numero}`);
  }
  await pessoaCom(TEO, 'Teo', { perfilEmpresaId: PERFIL_PRONTO.ADMINISTRADOR, departamentos: [] });

  await abrirNavegador();
  const maiorCabecalho = { bytes: 0, url: '' };
  page.on('response', (resposta) => {
    if (new URL(resposta.url()).port !== new URL(page.url()).port) return;
    void resposta.headersArray().then((cabecalhos) => {
      const bytes = cabecalhos.reduce((total, { name, value }) => total + name.length + value.length + 4, 0);
      if (bytes > maiorCabecalho.bytes) Object.assign(maiorCabecalho, { bytes, url: resposta.url() });
    }, () => undefined);
  });

  await entrar(TEO);
  const cartoes = page.getByRole('list', { name: 'Departamentos' }).getByRole('button');
  expect(await cartoes.count()).toBeGreaterThanOrEqual(QUANTOS);
  await page.getByPlaceholder('Buscar departamento…').fill('unidade 299');
  await expect(cartoes).toHaveCount(1);
  await escolher('Unidade 299');

  for (const [rota, titulo] of [
    ['/documents', 'Arquivos'],
    ['/documents/upload', 'Protocolar Documento'],
    ['/admin/departamentos', 'Departamentos'],
  ] as const) {
    await page.goto(rota);
    await expect(page).toHaveURL(new RegExp(`${rota}$`));
    await expect(page.getByRole('main').getByRole('heading', { name: titulo, exact: true })).toBeVisible({ timeout: 60_000 });
    await expect(tarja()).toContainText(`${PREFIXO} Unidade 299`);
  }

  await page.goto('/documents');
  await trocarPara('Unidade 007');
  await page.reload();
  await expect(tarja()).toContainText(`${PREFIXO} Unidade 007`);

  const depois = await tamanhoDoCookie();
  test.info().annotations.push({
    type: 'tamanhos',
    description: `cookie: ${antes} bytes com 2 departamentos, ${depois} com ${QUANTOS}; maior cabeçalho de resposta: ${maiorCabecalho.bytes} (${maiorCabecalho.url})`,
  });
  console.info(test.info().annotations.at(-1)?.description);
  // As permissões da empresa e o nome variam de pessoa para pessoa; a lista faria dezenas de KB.
  expect(depois - antes).toBeLessThan(600);
  expect(maiorCabecalho.bytes).toBeLessThan(8 * 1024);
});
