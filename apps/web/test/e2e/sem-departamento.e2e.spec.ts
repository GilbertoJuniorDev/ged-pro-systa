import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { MODO_USO, PERFIL_PRONTO } from '@ged/types';

import { departamentoDaSessao, pedirApi, type CorpoDoPedido } from './support/api';
import { pessoaCom } from './support/convite';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { deixarSemDepartamento } from './support/sem-departamento';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE } from './support/visual-state';

/**
 * Um Documento sem departamento nunca fica inalcançável: é excluído, visto na Lixeira e
 * restaurado, e o pedido de exclusão dele é decidido no GED, em qualquer Departamento ativo.
 * Usa um Documento avulso que já exista (ou protocola um e o deixa sem departamento) e o deixa
 * como estava. Ninguém decide o próprio pedido: quem pede é um administrador do teste, que fica
 * desativado ao final.
 */

test.describe.configure({ mode: 'serial' });

const SOLICITANTE = { nome: 'Solicitante', email: 'e2e-solicitante@ged.local', password: 'Solicitante-e2e-2026!', cpf: '39053344705' };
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

const api = <T>(
  method: string,
  path: string,
  { como = token, ...corpo }: CorpoDoPedido & { readonly como?: string } = {},
): Promise<T> => pedirApi<T>(context.request, apiUrl + path, { method, token: como, ...corpo });

async function documentoSemDepartamento(): Promise<Documento> {
  const departamentoId = await departamentoDaSessao(context);
  const { data } = await api<{ data: readonly Documento[] }>(
    'GET', `/documents?departamentoId=${departamentoId}&incluirSemDepartamento=true&semDossie=true&limit=100`,
  );
  const existente = data.find((d) => d.departamentoId === null && d.classeId === null && !d.exclusaoPendente);
  if (existente) return existente;
  const [tipo] = await api<readonly { id: string }[]>('GET', '/tipos-documentais');
  if (!tipo) throw new Error('Cadastre um Tipo documental antes de rodar este e2e.');
  const criado = await api<Documento>('POST', '/documents', {
    multipart: {
      nome: 'Documento sem departamento (e2e)',
      origem: 'NATO_DIGITAL',
      tipoDocumentalId: tipo.id,
      departamentoId,
      fundamento: 'DADOS_PESSOAIS',
      arquivo: { name: 'sem-departamento-e2e.txt', mimeType: 'text/plain', buffer: Buffer.from('e2e') },
    },
  });
  await deixarSemDepartamento(criado.id);
  return criado;
}

/** Token de um administrador que não é o da tela. Reaproveita o usuário de execuções anteriores. */
async function entrarComoSolicitante(): Promise<string> {
  solicitanteId = await pessoaCom(
    context.request,
    apiUrl,
    (method, rota, data) => api(method, rota, { data }),
    SOLICITANTE,
    { perfilEmpresaId: PERFIL_PRONTO.ADMINISTRADOR },
  );
  const { email, password } = SOLICITANTE;
  const { accessToken } = await api<{ accessToken: string }>('POST', '/auth/login', { data: { email, password } });
  return accessToken;
}

const linha = () => page.getByRole('row').filter({ hasText: documento.nome });
const aviso = (texto: string) => page.locator('[data-sonner-toast]').filter({ hasText: texto }).first();

/** Abre a tela e busca o Documento, que pode não estar na primeira página. */
async function abrir(rota: string): Promise<void> {
  // Só se escreve com a lista carregada (antes, o campo é só o HTML do servidor) e só se segue com a resposta
  // da busca: quando ela chega, a tabela recarrega e fecha o menu que estiver aberto.
  // Sai da tela anterior antes de esperar: um pedido dela ainda em curso contaria como a lista da nova.
  await page.goto('about:blank');
  const carregada = page.waitForResponse(
    (r) => r.url().startsWith(apiUrl) && /\/documents(\/lixeira|\/exclusoes-pendentes)?\?/.test(r.url()),
  );
  await page.goto(rota);
  await carregada;
  const buscada = page.waitForResponse((r) => r.url().startsWith(apiUrl) && r.url().includes('search='));
  await page.getByPlaceholder(/^Buscar/).first().fill(documento.nome);
  await buscada;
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
  await passarAoModo(context, modo, MODO_USO.RED);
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
  await passarAoModo(context, modo, MODO_USO.GED);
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
