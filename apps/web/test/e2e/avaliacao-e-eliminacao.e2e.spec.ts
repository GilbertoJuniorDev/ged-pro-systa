import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import {
  EXECUCAO_DE_ELIMINACAO_DISPONIVEL,
  MODO_USO,
  type ClasseDto,
  type ConfiguracaoDaAvaliacao,
  type DestinacaoFinal,
  type DocumentDto,
  type ListagemDto,
  type ListagemResumoDto,
  type PaginatedResult,
  type TemporalidadeDto,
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
 * Comissão, Transferência em lote, Avaliação, Recolhimento e Eliminação (GED), com cliques reais, de ponta a
 * ponta. O administrador monta a Listagem; quem a aprova é outra pessoa (`E2E_USER_EMAIL` e
 * `E2E_USER_PASSWORD`), com um perfil de teste. Cria três Classes, reaproveitadas a cada execução, e quatro
 * Documentos, que no fim vão para a Lixeira; o recolhido continua no Acervo, porque a Fase Permanente é para
 * sempre. As guias e os termos emitidos também ficam. Precisa da empresa cadastrada.
 */

test.describe.configure({ mode: 'serial' });

const USUARIO = { email: process.env['E2E_USER_EMAIL'] ?? '', password: process.env['E2E_USER_PASSWORD'] ?? '' };
const PERFIL = 'E2E eliminação';
// Começa por número para cair na primeira página, que é por ordem de nome.
const PREFIXO = '000 E2E avaliação';
const NOME = `${PREFIXO} ${Date.now()}`;
const LARGURAS = [375, 768, 1024, 1440] as const;

let admin: BrowserContext;
let aprovador: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let departamentoId = '';
let tipoDocumentalId = '';
let devolverPerfis: (() => Promise<unknown>) | undefined;
let configuracao: ConfiguracaoDaAvaliacao | undefined;
const criados: string[] = [];

let aEliminar: DocumentDto;
let aRecolher: DocumentDto;
let antesDoPrazo: DocumentDto;
let vencido: DocumentDto;

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });

/** Classe folha com estes prazos, em anos, a contar da data do documento. */
async function classeCom(codigo: string, prazoCorrente: number, destinacao: DestinacaoFinal): Promise<string> {
  const existente = (await comoAdmin<readonly ClasseDto[]>('GET', '/classes')).find((c) => c.codigo === codigo);
  const { id } =
    existente ??
    (await comoAdmin<ClasseDto>('POST', '/classes', {
      codigo, nome: `E2E avaliação ${codigo}`, classeMaeId: null, departamentoIds: [],
    }));
  if (existente && !existente.isActive) await comoAdmin('PATCH', `/classes/${id}`, { isActive: true });
  if ((await comoAdmin<readonly TemporalidadeDto[]>('GET', `/classes/${id}/temporalidades`)).length === 0) {
    await comoAdmin('POST', `/classes/${id}/temporalidades`, {
      prazoCorrente, prazoIntermediario: 0, unidade: 'ANOS', eventoInicio: 'DATA_DOCUMENTO', destinacao, baseLegal: 'Teste e2e',
    });
  }
  return id;
}

async function protocolar(nome: string, classeId: string, campos: Record<string, string> = {}): Promise<DocumentDto> {
  const documento = await pedirPelaSessao<DocumentDto>(admin, `${apiUrl}/documents`, {
    method: 'POST',
    multipart: {
      nome: `${NOME} ${nome}`, origem: 'NATO_DIGITAL', nivelAcesso: 'PUBLICO', dataDocumento: '2020-01-02',
      tipoDocumentalId, departamentoId, classeId, ...campos,
      arquivo: { name: 'e2e.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') },
    },
  });
  criados.push(documento.id);
  return documento;
}

/** Uma Listagem interrompida prenderia os itens dela. */
async function cancelarListagensDoTeste(): Promise<void> {
  const { data } = await comoAdmin<PaginatedResult<ListagemResumoDto>>(
    'GET', `/eliminacao/listagens?departamentoId=${departamentoId}&limit=100`,
  );
  for (const { id, status } of data) {
    if (!['MONTADA', 'APROVADA', 'EM_EDITAL'].includes(status)) continue;
    const { itens } = await comoAdmin<ListagemDto>('GET', `/eliminacao/listagens/${id}`);
    if (itens.every(({ nome }) => nome.startsWith(PREFIXO))) await comoAdmin('POST', `/eliminacao/listagens/${id}/cancelar`);
  }
}

const linha = ({ nome }: DocumentDto): Locator => page.getByRole('row').filter({ hasText: nome });
const marcar = ({ nome }: DocumentDto) => page.getByRole('checkbox', { name: `Selecionar ${nome}` }).click();
const janela = (tela: Page, nome: string): Locator => tela.getByRole('dialog', { name: nome });
const semJanela = (tela: Page) => expect(tela.getByRole('dialog')).toHaveCount(0);

/** O PDF chega com este começo de nome e não vem vazio. */
async function baixaPdf(tela: Page, botao: Locator, ficheiro: RegExp): Promise<void> {
  const [download] = await Promise.all([tela.waitForEvent('download'), botao.click()]);
  expect(download.suggestedFilename()).toMatch(ficheiro);
  const partes: Buffer[] = [];
  for await (const parte of await download.createReadStream()) partes.push(Buffer.from(parte as Uint8Array));
  expect(Buffer.concat(partes).subarray(0, 5).toString()).toBe('%PDF-');
}

/** Contraste e largura da tela como está, nas quatro larguras e nos dois Temas, com os prints. */
async function medir(tela: Page, nome: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  const original = await tela.evaluate(() => document.documentElement.className);
  const alvo = (await tela.getByRole('dialog').count()) > 0 ? 'dialog' : 'main';
  for (const width of LARGURAS) {
    await tela.setViewportSize({ width, height: 900 });
    for (const theme of THEME_MODES) {
      await tela.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      await waitForSettledLayout(tela);
      const caso = `avaliacao-${nome}--${width}--${theme}`;
      await tela.screenshot({ path: path.join(VISUAL_OUT_DIR, `${caso}.png`) });
      const { violations } = await new AxeBuilder({ page: tela }).include(alvo).withRules(['color-contrast']).analyze();
      expect.soft(violations.flatMap(({ nodes }) => nodes.map(({ target }) => target)), caso).toEqual([]);
      expect.soft(await measureOverflow(tela), caso).toBeNull();
    }
  }
  await tela.evaluate((classes) => (document.documentElement.className = classes), original);
  await tela.setViewportSize({ width: 1280, height: 800 });
}

async function decidir(documento: DocumentDto, decisao: 'Eliminar' | 'Guarda permanente'): Promise<void> {
  await marcar(documento);
  await page.getByRole('region', { name: 'Decidir em lote' }).getByRole('button', { name: 'Decidir' }).click();
  const dialogo = janela(page, 'Decidir a destinação');
  await dialogo.getByRole('radio', { name: new RegExp(`^${decisao}`) }).check();
  await dialogo.getByRole('button', { name: 'Registrar decisão' }).click();
  await semJanela(page);
  await expect(linha(documento)).toContainText(decisao);
  await expect(linha(documento)).not.toContainText('Aguardando decisão');
}

/** Pela tela, até a Listagem montada; devolve o endereço dela. */
async function montarListagem(): Promise<string> {
  await page.goto('/documents/eliminacao');
  await marcar(aEliminar);
  await page.getByRole('region', { name: 'Montar uma Listagem' }).getByRole('button', { name: 'Montar Listagem' }).click();
  await janela(page, 'Montar a Listagem de eliminação?').getByRole('button', { name: 'Montar Listagem' }).click();
  await expect(page).toHaveURL(/\/documents\/eliminacao\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Aguardando aprovação').first()).toBeVisible();
  return new URL(page.url()).pathname;
}

async function cancelarListagem(): Promise<void> {
  await page.getByRole('button', { name: 'Cancelar Listagem' }).click();
  await janela(page, 'Cancelar a Listagem?').getByRole('button', { name: 'Cancelar Listagem' }).click();
  await expect(page.getByRole('note')).toContainText('Listagem cancelada.');
  await expect(page.getByRole('group', { name: 'Ações da Listagem' })).toHaveCount(0);
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.skip(USUARIO.email === '' || USUARIO.password === '', 'E2E_USER_EMAIL/E2E_USER_PASSWORD não definidas.');
  test.setTimeout(240_000);
  admin = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  admin.setDefaultNavigationTimeout(120_000);
  page = await admin.newPage();
  await loginAsAdmin(page);
  const conexao = await connectApi(admin.request);
  apiUrl = conexao.url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste grava dados e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  departamentoId = await departamentoDaSessao(admin);
  modo = createModeSwitcher(conexao, ORIGINAL_MODE_FILE);
  await modo.restore();
  await passarAoModo(admin, modo, MODO_USO.GED);
  await removerPerfis(comoAdmin, PERFIL); // os que ficaram de uma execução interrompida
  await cancelarListagensDoTeste();
  configuracao = await comoAdmin<ConfiguracaoDaAvaliacao>('GET', '/company/avaliacao');

  tipoDocumentalId = (await comoAdmin<readonly TipoDocumentalDto[]>('GET', '/tipos-documentais'))[0]?.id ?? '';
  const elimina = await classeCom('T91', 0, 'ELIMINACAO');
  aEliminar = await protocolar('a eliminar', elimina);
  aRecolher = await protocolar('a recolher', await classeCom('T92', 0, 'GUARDA_PERMANENTE'));
  antesDoPrazo = await protocolar('antes do prazo', await classeCom('T93', 100, 'ELIMINACAO'));
  vencido = await protocolar('vencido', elimina, { validade: '2021-01-02' });

  const perfil = await criarPerfil(comoAdmin, {
    nome: `${PERFIL} ${Date.now()}`, escopo: 'DEPARTAMENTO', permissoes: ['VISUALIZAR', 'APROVAR_ELIMINACAO'],
  });
  devolverPerfis = await darPerfis(comoAdmin, USUARIO.email, {
    perfilEmpresaId: null,
    departamentos: [{ departamentoId, perfilId: perfil.id }],
  });
  aprovador = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  aprovador.setDefaultNavigationTimeout(120_000);
  await loginAs(await aprovador.newPage(), USUARIO.email, USUARIO.password);
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  try {
    if (configuracao) {
      await passarAoModo(admin, modo, MODO_USO.GED); // no RED a API recusa as Listagens
      await cancelarListagensDoTeste();
      await comoAdmin('PUT', '/company/avaliacao', configuracao);
    }
    await devolverPerfis?.();
    if (apiUrl) await removerPerfis(comoAdmin, PERFIL);
    if (criados.length > 0) {
      await passarAoModo(admin, modo, MODO_USO.RED); // só no RED se exclui sem pedir a outra pessoa
      const token = await tokenDaSessao(admin);
      for (const id of criados) {
        await chamarApi(admin.request, `${apiUrl}/documents/${id}`, { method: 'DELETE', token, data: { motivo: 'Fim do e2e' } });
      }
    }
  } finally {
    await modo?.restore();
    await aprovador?.close();
    await admin?.close();
  }
});

test('Empresa: a Comissão, o Edital e o prazo ficam gravados', async () => {
  test.setTimeout(180_000);
  await comoAdmin('PUT', '/company/avaliacao', { comissao: [], editalObrigatorio: false, editalPrazoDias: 30 });
  await page.goto('/admin/empresa');
  await page.getByRole('tab', { name: 'Comissão de avaliação' }).click();
  await expect(page).toHaveURL(/aba=comissao$/);
  await page.getByRole('button', { name: 'Adicionar membro' }).click();
  const membro = page.getByRole('group', { name: 'Membro 1' });
  await expect(membro.getByLabel('Nome')).toBeFocused();
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(membro.getByText('Informe o nome')).toBeVisible();
  await membro.getByLabel('Nome').fill('Ana do Teste');
  await membro.getByLabel('Cargo').fill('Arquivista');
  await page.getByRole('checkbox', { name: 'Exigir Edital antes da Eliminação' }).check();
  await page.getByLabel('Prazo do Edital, em dias').fill('45');
  await medir(page, 'comissao');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'Comissão de avaliação salva.' })).toBeVisible();

  await page.reload();
  await expect(membro.getByLabel('Nome')).toHaveValue('Ana do Teste');
  await expect(page.getByLabel('Prazo do Edital, em dias')).toHaveValue('45');
  await expect(page.getByRole('checkbox', { name: 'Exigir Edital antes da Eliminação' })).toBeChecked();
});

test('Transferências: o lote sai em uma guia só, e antes do prazo exige justificativa', async () => {
  test.setTimeout(180_000);
  await page.goto('/documents/transferencias');
  await marcar(aEliminar);
  await marcar(aRecolher);
  await marcar(antesDoPrazo);
  await page.getByRole('region', { name: 'Transferir e gerar guia' }).getByRole('button', { name: 'Transferir e gerar guia' }).click();
  const dialogo = janela(page, 'Transferir e gerar a guia?');
  await expect(dialogo).toContainText('1 de 3 itens ainda não cumpriu o prazo da Fase Corrente.');
  await expect(dialogo.getByRole('button', { name: 'Transferir' })).toBeDisabled();
  await dialogo.getByLabel('Justificativa').fill('Mudança de sala');
  await medir(page, 'transferir');
  await dialogo.getByRole('button', { name: 'Transferir' }).click();
  await semJanela(page);

  const registrada = page.getByRole('status').filter({ hasText: /^Guia de Transferência \d+\/\d{4} registrada, com 3 itens\./ });
  await expect(registrada).toBeVisible();
  for (const documento of [aEliminar, aRecolher, antesDoPrazo]) {
    await expect(page.getByRole('checkbox', { name: `Selecionar ${documento.nome}` })).toHaveCount(0);
  }
  await baixaPdf(page, registrada.getByRole('button', { name: 'Baixar guia (PDF)' }), /^guia-de-transferencia-\d+-\d{4}\.pdf$/);
  await expect(page.getByRole('region', { name: 'Guias de Transferência emitidas' }).getByRole('row').nth(1)).toContainText('3 itens');
});

test('Avaliação: cada fila mostra a regra, e a decisão fica registrada', async () => {
  test.setTimeout(240_000);
  await page.goto('/documents/avaliacao');
  await expect(linha(aEliminar)).toContainText('Temporalidade v1');
  await expect(linha(aEliminar)).toContainText('Destinação prevista: Eliminação');
  await expect(linha(antesDoPrazo)).toHaveCount(0); // o prazo dele ainda corre
  await decidir(aEliminar, 'Eliminar');
  await medir(page, 'avaliacao');

  await page.getByRole('tab', { name: /^Para recolhimento/ }).click();
  await expect(page).toHaveURL(/aba=recolhimento$/);
  await marcar(aRecolher);
  await page.getByRole('region', { name: 'Decidir em lote' }).getByRole('button', { name: 'Decidir' }).click();
  await expect(janela(page, 'Decidir a destinação').getByRole('radio', { name: /^Eliminar/ })).toBeDisabled();
  await medir(page, 'decidir');
  await page.keyboard.press('Escape');
  await semJanela(page);
  await page.getByRole('button', { name: 'Limpar seleção' }).click();
  await decidir(aRecolher, 'Guarda permanente');
});

test('Acervo: um documento vencido vai à Avaliação, e mantê-lo não muda nada nele', async () => {
  test.setTimeout(180_000);
  await page.goto('/documents?view=documentos&validade=VENCIDOS');
  await linha(vencido).getByRole('button', { name: `Ações de ${vencido.nome}` }).click();
  await page.getByRole('menuitem', { name: 'Enviar para avaliação' }).click();
  const dialogo = janela(page, 'Enviar para avaliação?');
  await dialogo.getByLabel('Motivo').fill('Não será renovado');
  await dialogo.getByRole('button', { name: 'Enviar para avaliação' }).click();
  await semJanela(page);

  await page.goto('/documents/avaliacao?aba=enviados');
  await expect(linha(vencido)).toContainText('Não será renovado');
  await page.getByRole('button', { name: `Manter como está: ${vencido.nome}` }).click();
  await janela(page, 'Manter o documento como está?').getByRole('button', { name: 'Manter como está' }).click();
  await expect(linha(vencido)).toHaveCount(0);
  const depois = await comoAdmin<DocumentDto>('GET', `/documents/${vencido.id}`);
  expect([depois.fase, depois.validade]).toEqual([vencido.fase, vencido.validade]);
});

test('Recolhimento: gera o termo, e o documento passa à Fase Permanente', async () => {
  test.setTimeout(180_000);
  await page.goto('/documents/recolhimento');
  await marcar(aRecolher);
  await medir(page, 'recolhimento');
  await page.getByRole('region', { name: 'Recolher e gerar termo' }).getByRole('button', { name: 'Recolher e gerar termo' }).click();
  await janela(page, 'Recolher e gerar o termo?').getByRole('button', { name: 'Recolher', exact: true }).click();
  await semJanela(page);
  const registrado = page.getByRole('status').filter({ hasText: /^Termo de Recolhimento \d+\/\d{4} registrado/ });
  await expect(registrado).toBeVisible();
  await baixaPdf(page, registrado.getByRole('button', { name: 'Baixar termo (PDF)' }), /^termo-de-recolhimento-\d+-\d{4}\.pdf$/);
  expect((await comoAdmin<DocumentDto>('GET', `/documents/${aRecolher.id}`)).fase).toBe('PERMANENTE');
});

test('Eliminação: quem monta não aprova; outra pessoa aprova e publica o Edital', async () => {
  test.setTimeout(300_000);
  const endereco = await montarListagem();
  await expect(page.getByText(/Você montou esta Listagem, então aprovar, recusar e executar cabem a outra pessoa/)).toBeVisible();
  await expect(page.getByRole('group', { name: 'Ações da Listagem' }).getByRole('button')).toHaveText(['Cancelar Listagem']);
  await medir(page, 'listagem');
  await baixaPdf(page, page.getByRole('button', { name: 'Listagem (PDF)' }), /^listagem-de-eliminacao-\d+-\d{4}\.pdf$/);

  const [dele] = aprovador.pages() as [Page];
  await dele.goto(endereco);
  await dele.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await janela(dele, 'Aprovar a Listagem?').getByRole('button', { name: 'Aprovar' }).click();
  await semJanela(dele);
  await dele.getByRole('button', { name: 'Publicar Edital' }).click();
  await janela(dele, 'Publicar o Edital de ciência?').getByRole('button', { name: 'Publicar Edital' }).click();
  await expect(dele.getByText(/O Edital de ciência está publicado\. A execução é liberada depois de/)).toBeVisible();
  await expect(dele.getByRole('button', { name: 'Executar Eliminação' })).toHaveCount(0); // o prazo está correndo
  await medir(dele, 'listagem-em-edital');
  await baixaPdf(dele, dele.getByRole('button', { name: 'Edital (PDF)' }), /^edital-de-ciencia-\d+-\d{4}\.pdf$/);

  await page.reload();
  await expect(page.getByText('Em Edital', { exact: true }).first()).toBeVisible();
  await cancelarListagem();
});

test('Eliminação: a recusa pede o motivo, e os itens voltam a poder entrar em outra Listagem', async () => {
  test.setTimeout(240_000);
  const endereco = await montarListagem();
  const [dele] = aprovador.pages() as [Page];
  await dele.goto(endereco);
  await dele.getByRole('button', { name: 'Recusar' }).click();
  const dialogo = janela(dele, 'Recusar a Listagem?');
  await expect(dialogo.getByRole('button', { name: 'Recusar Listagem' })).toBeDisabled();
  await dialogo.getByLabel('Motivo').fill('Falta conferir a caixa');
  await dialogo.getByRole('button', { name: 'Recusar Listagem' }).click();
  await expect(dele.getByRole('note')).toContainText('Motivo: Falta conferir a caixa.');

  await page.goto('/documents/eliminacao');
  await expect(page.getByRole('checkbox', { name: `Selecionar ${aEliminar.nome}` })).toBeEnabled();
});

test('Eliminação sem Edital: a execução pede o número da Listagem ou, enquanto fechada, diz por quê', async () => {
  test.setTimeout(300_000);
  await comoAdmin('PUT', '/company/avaliacao', { comissao: [], editalObrigatorio: false, editalPrazoDias: 30 });
  const endereco = await montarListagem();
  const [dele] = aprovador.pages() as [Page];
  await dele.goto(endereco);
  await dele.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await janela(dele, 'Aprovar a Listagem?').getByRole('button', { name: 'Aprovar' }).click();
  await semJanela(dele);

  const executar = dele.getByRole('button', { name: 'Executar Eliminação' });
  if (!EXECUCAO_DE_ELIMINACAO_DISPONIVEL) {
    await expect(executar).toBeDisabled();
    await expect(executar).toHaveAccessibleDescription('A execução da Eliminação ainda não está disponível nesta versão.');
    await medir(dele, 'execucao-fechada');
    await page.reload();
    await cancelarListagem();
    return;
  }

  const { numero } = await comoAdmin<ListagemDto>('GET', `/eliminacao/listagens/${endereco.split('/').pop() ?? ''}`);
  await executar.click();
  const dialogo = janela(dele, 'Executar a Eliminação?');
  const eliminar = dialogo.getByRole('button', { name: 'Eliminar definitivamente' });
  await dialogo.getByLabel(`Digite ${numero} para confirmar`).fill('0/0000');
  await expect(eliminar).toBeDisabled();
  await dialogo.getByLabel(`Digite ${numero} para confirmar`).fill(numero);
  await medir(dele, 'executar');
  await eliminar.click();
  await semJanela(dele);
  await expect(dele.getByText('Executada', { exact: true }).first()).toBeVisible();
  await expect(dele.getByText(aEliminar.nome)).toBeVisible(); // a cópia do item continua na Listagem
  await baixaPdf(dele, dele.getByRole('button', { name: 'Termo de Eliminação (PDF)' }), /^termo-de-eliminacao-\d+-\d{4}\.pdf$/);
  const resposta = await chamarApi(admin.request, `${apiUrl}/documents/${aEliminar.id}`, { method: 'GET', token: await tokenDaSessao(admin) });
  expect(resposta.status()).toBe(404);
});

test('no RED as telas não existem, e nada é pedido à API', async () => {
  test.setTimeout(120_000);
  await passarAoModo(admin, modo, MODO_USO.RED);
  const pedidos: string[] = [];
  page.on('request', (request) => {
    if (['/avaliacao', '/atos', '/eliminacao', '/company/avaliacao'].some((rota) => request.url().startsWith(apiUrl + rota))) {
      pedidos.push(request.url());
    }
  });
  for (const rota of ['/documents/avaliacao', '/documents/recolhimento', '/documents/eliminacao']) {
    await page.goto(rota);
    await expect(page.getByText('Disponível apenas no modo GED')).toBeVisible();
  }
  await page.goto('/admin/empresa?aba=comissao');
  await expect(page.getByRole('tab', { name: 'Dados da empresa' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Comissão de avaliação' })).toHaveCount(0);
  expect(pedidos).toEqual([]);
});
