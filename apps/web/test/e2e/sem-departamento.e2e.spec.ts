import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { MODO_USO, type ModoUso } from '@ged/types';

import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { refreshSession } from './support/visual-check';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE } from './support/visual-state';

/**
 * Um Documento sem departamento nunca fica inalcançável: é excluído, visto na Lixeira e
 * restaurado, e o pedido de exclusão dele é decidido no GED, em qualquer Departamento ativo.
 * Usa um Documento avulso que já exista (ou protocola um) e o deixa como estava. Ninguém decide
 * o próprio pedido: quem pede é um administrador do teste, que fica desativado ao final.
 */

test.describe.configure({ mode: 'serial' });

const SOLICITANTE = { email: 'e2e-solicitante@ged.local', password: 'Solicitante-e2e-2026!' };
const MOTIVO = 'Teste e2e: documento sem departamento';

interface Documento {
  readonly id: string;
  readonly nome: string;
  readonly departamentoId: string | null;
  readonly classeId: string | null;
  readonly exclusaoPendente: unknown;
}

let context: BrowserContext;
let page: Page;
let apiUrl = '';
let token = '';
let modo: ModeSwitcher | undefined;
let documento: Documento;
let solicitanteId: string | undefined;

async function api<T>(
  method: string,
  path: string,
  options: { readonly como?: string; readonly data?: unknown; readonly multipart?: Record<string, string | { name: string; mimeType: string; buffer: Buffer }> } = {},
): Promise<T> {
  const { como = token, ...body } = options;
  const response = await context.request.fetch(apiUrl + path, {
    method,
    headers: { authorization: `Bearer ${como}` },
    ...body,
  });
  if (!response.ok()) throw new Error(`${method} ${path}: ${response.status()} ${await response.text()}`);
  const json = (response.status() === 204 ? {} : await response.json()) as { data: T };
  return json.data;
}

async function documentoSemDepartamento(): Promise<Documento> {
  const { data } = await api<{ data: readonly Documento[] }>('GET', '/documents?semDossie=true&limit=100');
  const existente = data.find((d) => d.departamentoId === null && d.classeId === null && !d.exclusaoPendente);
  if (existente) return existente;
  const [tipo] = await api<readonly { id: string }[]>('GET', '/tipos-documentais');
  if (!tipo) throw new Error('Cadastre um Tipo documental antes de rodar este e2e.');
  return api<Documento>('POST', '/documents', {
    multipart: {
      nome: 'Documento sem departamento (e2e)',
      origem: 'NATO_DIGITAL',
      tipoDocumentalId: tipo.id,
      arquivo: { name: 'sem-departamento-e2e.txt', mimeType: 'text/plain', buffer: Buffer.from('e2e') },
    },
  });
}

/** Token de um administrador que não é o da tela. Reaproveita o usuário de execuções anteriores. */
async function entrarComoSolicitante(): Promise<string> {
  const usuarios = await api<readonly { id: string; email: string }[]>('GET', '/users');
  solicitanteId = usuarios.find((u) => u.email === SOLICITANTE.email)?.id;
  if (solicitanteId) {
    await api('PATCH', `/users/${solicitanteId}/status`, { data: { isActive: true } });
  } else {
    const criado = await api<{ id: string }>('POST', '/users', {
      data: {
        ...SOLICITANTE,
        name: 'Solicitante e2e',
        role: 'ADMIN',
        pessoaFisica: { nome: 'Solicitante', sobrenome: 'e2e', cpf: '39053344705', dataNascimento: '1990-01-01', sexo: 'M' },
      },
    });
    solicitanteId = criado.id;
  }
  const { accessToken } = await api<{ accessToken: string }>('POST', '/auth/login', { data: SOLICITANTE });
  return accessToken;
}

async function passarAoModo(modoUso: ModoUso): Promise<void> {
  await modo?.ensure(modoUso);
  await refreshSession(context, modoUso);
}

const linha = () => page.getByRole('row').filter({ hasText: documento.nome });
const aviso = (texto: string) => page.locator('[data-sonner-toast]').filter({ hasText: texto }).first();

/** Abre a tela e busca o Documento, que pode não estar na primeira página. */
async function abrir(rota: string): Promise<void> {
  await page.goto(rota);
  await page.getByPlaceholder(/^Buscar/).first().fill(documento.nome);
}

/** O Documento aparece, com o selo, em dois Departamentos ativos diferentes. */
async function vistoEmQualquerDepartamento(rota: string): Promise<void> {
  for (let vez = 0; vez < 2; vez += 1) {
    await abrir(rota);
    await expect(linha()).toContainText('Sem departamento');
    await trocarDepartamento();
  }
}

async function trocarDepartamento(): Promise<void> {
  const tarja = page.getByRole('region', { name: 'Departamento ativo' });
  await tarja.getByRole('button', { name: 'Trocar departamento' }).click();
  const outro = page.getByRole('list', { name: 'Departamentos' }).locator('button:not([aria-current="true"])').first();
  const nome = (await outro.innerText()).trim();
  await outro.click();
  await expect(tarja).toContainText(nome);
}

/** A linha que tinha o foco saiu: ele vai para a linha seguinte ou, sem linhas, para a tabela. */
async function focoContinuaNaLista(): Promise<void> {
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('table') !== null)).toBe(true);
}

async function restaurarNaLixeira(): Promise<void> {
  await abrir('/documents/lixeira');
  await linha().getByRole('button', { name: `Restaurar: ${documento.nome}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restaurar documento' }).click();
  await expect(aviso('Documento restaurado')).toBeVisible();
  await expect(linha()).toHaveCount(0);
  await focoContinuaNaLista();
  await abrir('/documents?view=avulsos');
  await expect(linha()).toContainText('Sem departamento');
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
    throw new Error(`Este teste cria um usuário e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  const sessao = (await (await context.request.get('/api/auth/session')).json()) as { user: { accessToken: string } };
  token = sessao.user.accessToken;
  modo = createModeSwitcher(conexao, ORIGINAL_MODE_FILE);
  await modo.restore();
  await passarAoModo(MODO_USO.RED);
  documento = await documentoSemDepartamento();
});

test.afterAll(async () => {
  if (solicitanteId) await api('PATCH', `/users/${solicitanteId}/status`, { data: { isActive: false } });
  await modo?.restore();
  await context?.close();
});

test('RED: é excluído, aparece na Lixeira em qualquer Departamento ativo e é restaurado', async () => {
  test.setTimeout(180_000);
  await abrir('/documents?view=avulsos');
  await linha().getByRole('button', { name: `Ações de ${documento.nome}` }).click();
  await page.getByRole('menuitem', { name: 'Excluir' }).click();
  const janela = page.getByRole('dialog', { name: 'Excluir documento?' });
  await janela.getByLabel('Motivo da exclusão').fill(MOTIVO);
  await janela.getByRole('button', { name: 'Excluir' }).click();
  await expect(janela).toBeHidden();
  await expect(linha()).toHaveCount(0);
  await focoContinuaNaLista();

  await vistoEmQualquerDepartamento('/documents/lixeira');
  await restaurarNaLixeira();
});

test('GED: aparece em Classificar, e o pedido de exclusão é recusado, depois aprovado e desfeito', async () => {
  test.setTimeout(240_000);
  await passarAoModo(MODO_USO.GED);
  await page.goto('/documents/classificar-documentos');
  await expect(page.getByRole('region', { name: 'Documentos avulsos sem Classe' })).toContainText('Sem departamento');

  const solicitante = await entrarComoSolicitante();
  const pedir = () =>
    api('POST', `/documents/${documento.id}/pedido-exclusao`, { como: solicitante, data: { motivo: MOTIVO } });

  await pedir();
  await vistoEmQualquerDepartamento('/documents/exclusoes-pendentes');
  await abrir('/documents/exclusoes-pendentes');
  await linha().getByRole('button', { name: `Ações de ${documento.nome}` }).click();
  await page.getByRole('menuitem', { name: 'Recusar' }).click();
  const recusa = page.getByRole('dialog', { name: 'Recusar pedido de exclusão?' });
  await recusa.getByLabel('Motivo da recusa').fill(MOTIVO);
  await recusa.locator('button[type="submit"]').click();
  await expect(aviso('Pedido de exclusão recusado')).toBeVisible();
  await expect(linha()).toHaveCount(0);

  await pedir();
  await abrir('/documents/exclusoes-pendentes');
  await linha().getByRole('button', { name: `Ações de ${documento.nome}` }).click();
  await page.getByRole('menuitem', { name: 'Aprovar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Aprovar exclusão' }).click();
  await expect(aviso('Exclusão aprovada')).toBeVisible();
  await expect(linha()).toHaveCount(0);
  await restaurarNaLixeira();
});
