import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  MODO_USO,
  PERFIL_PRONTO,
  type ClasseDto,
  type DepartmentDto,
  type DocumentDto,
  type MeResponseDto,
  type ModoUso,
  type PaginatedResult,
  type PerfisDoUsuarioInput,
  type TipoDocumentalDto,
  type UserDto,
} from '@ged/types';

import { chamarApi, pedirPelaSessao, tokenDaSessao } from './support/api';
import { pessoaCom } from './support/convite';
import { hasAdminCredentials, loginAs, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE } from './support/visual-state';

/**
 * Os cinco perfis prontos, em GED e em RED: o que cada um vê no menu e na tela do Documento, o que faz e o
 * que lhe é recusado, na tela e na API. Uma pessoa por perfil, e uma com perfis em dois departamentos. As
 * pessoas ficam desativadas e sem perfis no fim, e os Documentos criados são removidos. Precisa do Mailhog.
 */

test.describe.configure({ mode: 'serial' });

const SENHA = 'Varredura-E2e-2026!';
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');
const NOME = `E2E varredura ${Date.now()}`;
const PAPEIS = ['adm', 'aud', 'ges', 'pro', 'con', 'dois'] as const;
type Papel = (typeof PAPEIS)[number];

const email = (papel: Papel): string => `e2e.varredura.${papel}@ged.local`;

interface Sessao {
  readonly context: BrowserContext;
  readonly page: Page;
}

let admin: BrowserContext;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let superId = '';
let tipoDocumentalId = '';
let classeId = '';
let fin: DepartmentDto;
let rh: DepartmentDto;
const sessoes = new Map<Papel, Sessao>();
const ids = new Map<Papel, string>();
const documentos: string[] = [];

const comoAdmin = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(admin, apiUrl + rota, { method, data });

function sessaoDe(papel: Papel): Sessao {
  const sessao = sessoes.get(papel);
  if (!sessao) throw new Error(`Sem sessão de ${papel}.`);
  return sessao;
}

const idDe = (papel: Papel): string => {
  const id = ids.get(papel);
  if (!id) throw new Error(`Sem o id de ${papel}.`);
  return id;
};

function arquivoDeDocumento(nome: string, departamentoId: string, campos: Record<string, string>) {
  return {
    nome: `${NOME} ${nome}`, origem: 'NATO_DIGITAL', tipoDocumentalId, departamentoId, classeId,
    ...(campos.nivelAcesso !== 'PUBLICO' && { fundamento: 'DADOS_PESSOAIS' }), ...campos,
    arquivo: { name: 'e2e.pdf', mimeType: 'application/pdf', buffer: PDF },
  };
}

async function criar(nome: string, departamentoId: string, campos: Record<string, string> = {}): Promise<DocumentDto> {
  const documento = await pedirPelaSessao<DocumentDto>(admin, `${apiUrl}/documents`, {
    method: 'POST',
    multipart: arquivoDeDocumento(nome, departamentoId, campos),
  });
  documentos.push(documento.id);
  return documento;
}

/** O status que a API dá a este pedido, feito por esta pessoa. */
async function status(papel: Papel, method: string, rota: string, data?: unknown): Promise<number> {
  const { context } = sessaoDe(papel);
  const resposta = await chamarApi(context.request, apiUrl + rota, { method, data, token: await tokenDaSessao(context) });
  return resposta.status();
}

/** Os status que cada pessoa recebe no mesmo pedido, para comparar de uma vez. */
async function cadaUm(papeis: readonly Papel[], method: string, rota: string): Promise<Partial<Record<Papel, number>>> {
  const recebidos: Partial<Record<Papel, number>> = {};
  for (const papel of papeis) recebidos[papel] = await status(papel, method, rota);
  return recebidos;
}

async function protocolar(papel: Papel, departamentoId: string): Promise<number> {
  const { context } = sessaoDe(papel);
  const resposta = await chamarApi(context.request, `${apiUrl}/documents`, {
    method: 'POST',
    token: await tokenDaSessao(context),
    multipart: arquivoDeDocumento(`protocolado por ${papel}`, departamentoId, {}),
  });
  if (resposta.ok()) documentos.push(((await resposta.json()) as { data: DocumentDto }).data.id);
  return resposta.status();
}

const nomesNaLista = async (departamentoId: string, papel: Papel): Promise<readonly string[]> => {
  const { data } = await pedirPelaSessao<PaginatedResult<DocumentDto>>(
    sessaoDe(papel).context,
    `${apiUrl}/documents?departamentoId=${departamentoId}&limit=100&search=${encodeURIComponent(NOME)}`,
    { method: 'GET' },
  );
  return data.map(({ nome }) => nome.slice(NOME.length + 1)).sort();
};

const nomeGravado = async (id: string): Promise<string> => (await comoAdmin<DocumentDto>('GET', `/documents/${id}`)).nome;

/** Quem não tem perfil em departamento nenhum não passa da seleção de departamento. */
async function entrarSemDepartamento(page: Page, quem: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('email').fill(quem);
  await page.getByTestId('password').fill(SENHA);
  await page.getByTestId('submit').click();
  await expect(page.getByText(/Você não tem perfil em nenhum departamento ativo/)).toBeVisible({ timeout: 120_000 });
}

async function passarAo(modoUso: ModoUso): Promise<void> {
  await passarAoModo(admin, modo, modoUso);
  for (const { context } of sessoes.values()) await passarAoModo(context, undefined, modoUso);
}

const ENTRADAS = ['Dashboard', 'Acervo', 'Arquivos', 'Protocolo', 'Gestão documental', 'Portal', 'Configurações'] as const;

/** O menu principal e os cartões de Configurações desta pessoa, na tela. */
async function confereMenu(
  papel: Papel,
  entradas: readonly (typeof ENTRADAS)[number][],
  cartoes: readonly string[],
): Promise<void> {
  const { page } = sessaoDe(papel);
  await page.goto('/configuracoes');
  await expect(page.getByRole('list', { name: 'Itens de Configurações' }).getByRole('heading'), papel).toHaveText([...cartoes]);
  const menu = page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });
  for (const entrada of ENTRADAS) {
    // Um grupo é o botão que o abre: "Expandir Gestão documental".
    const nome = new RegExp(entrada === 'Gestão documental' ? `(Expandir|Recolher) ${entrada}` : `^${entrada}`);
    const item = menu.getByRole('link', { name: nome }).or(menu.getByRole('button', { name: nome }));
    await expect(item, `${papel}: ${entrada}`).toHaveCount(entradas.includes(entrada) ? 1 : 0);
  }
}

/** Os atos que a tela do Documento oferece a esta pessoa, e os do menu de ações. */
async function confereAtos(papel: Papel, documento: DocumentDto, botoes: readonly string[], noMenu: readonly string[]) {
  const { page } = sessaoDe(papel);
  await page.goto(`/documents/${documento.id}`);
  await expect(page.getByRole('heading', { level: 1, name: documento.nome })).toBeVisible();
  const grupo = page.getByRole('group', { name: 'Ações do documento' });
  const menu = `Ações de ${documento.nome}`;
  await expect
    .poll(
      () => grupo.getByRole('button').evaluateAll((todos) => todos.map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim())),
      { message: papel },
    )
    .toEqual([...botoes, ...(noMenu.length > 0 ? [menu] : [])]);
  if (noMenu.length === 0) return;
  await grupo.getByRole('button', { name: menu }).click();
  await expect(page.getByRole('menuitem'), papel).toHaveText([...noMenu]);
  await page.keyboard.press('Escape');
}

async function confereRecusa(papel: Papel, rota: string, aviso: string): Promise<void> {
  const { page } = sessaoDe(papel);
  await page.goto(rota);
  await expect(page.getByRole('main'), `${papel}: ${rota}`).toContainText(aviso);
}

/** O endereço que a pessoa não abre a leva embora: ao início, ou à seleção quem não tem departamento. */
async function confereDesvio(papel: Papel, rota: string): Promise<void> {
  const { page } = sessaoDe(papel);
  await page.goto(rota);
  await page.waitForLoadState('networkidle');
  expect(new URL(page.url()).pathname, `${papel}: ${rota}`).toBe(papel === 'aud' ? '/selecionar-departamento' : '/');
}

const CADASTROS = ['Tipos documentais', 'Endereçamento', 'Departamentos', 'Usuários', 'Perfis e permissões', 'Aparência', 'Empresa e modo de uso', 'Auditoria', 'Sobre'];
const CARTOES_GED = {
  adm: ['Plano de Classificação', 'Tabela de Temporalidade', ...CADASTROS],
  aud: ['Auditoria', 'Sobre'],
  departamento: ['Plano de Classificação', 'Tabela de Temporalidade', 'Sobre'],
} as const;
const CARTOES_RED = {
  adm: ['Categorias', ...CADASTROS],
  aud: ['Auditoria', 'Sobre'],
  departamento: ['Categorias', 'Sobre'],
} as const;

const ACERVO = ['Dashboard', 'Acervo', 'Arquivos'] as const;
const SEMPRE = ['Portal', 'Configurações'] as const;

test.beforeAll(async ({ browser, request }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(420_000);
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

  const departamentos = (await comoAdmin<DepartmentDto[]>('GET', '/departments')).filter(({ isActive }) => isActive);
  const porNome = (nome: string): DepartmentDto => {
    const achado = departamentos.find((d) => d.nome === nome);
    if (!achado) throw new Error(`Este e2e precisa do departamento ${nome}.`);
    return achado;
  };
  fin = porNome(process.env['E2E_DEPARTMENT'] ?? 'Financeiro');
  rh = porNome('Recursos Humanos');
  const tipo = (await comoAdmin<TipoDocumentalDto[]>('GET', '/tipos-documentais'))[0];
  const classe = (await comoAdmin<ClasseDto[]>('GET', '/classes')).find(({ codigo }) => codigo === '010.1');
  if (!tipo || !classe) throw new Error('Este e2e precisa de um Tipo documental e da Classe 010.1.');
  tipoDocumentalId = tipo.id;
  classeId = classe.id;
  superId = (await comoAdmin<MeResponseDto>('GET', '/auth/me')).sub;

  const noFin = (perfilId: string) => ({ departamentoId: fin.id, perfilId });
  const perfis: Record<Papel, PerfisDoUsuarioInput> = {
    adm: { perfilEmpresaId: PERFIL_PRONTO.ADMINISTRADOR, departamentos: [] },
    aud: { perfilEmpresaId: PERFIL_PRONTO.AUDITOR, departamentos: [] },
    ges: { perfilEmpresaId: null, departamentos: [noFin(PERFIL_PRONTO.GESTOR_DOCUMENTAL)] },
    pro: { perfilEmpresaId: null, departamentos: [noFin(PERFIL_PRONTO.PROTOCOLISTA)] },
    con: { perfilEmpresaId: null, departamentos: [noFin(PERFIL_PRONTO.CONSULTA)] },
    dois: {
      perfilEmpresaId: null,
      departamentos: [noFin(PERFIL_PRONTO.GESTOR_DOCUMENTAL), { departamentoId: rh.id, perfilId: PERFIL_PRONTO.CONSULTA }],
    },
  };
  for (const papel of PAPEIS) {
    const pessoa = { email: email(papel), password: SENHA, nome: `Varredura ${papel}` };
    ids.set(papel, await pessoaCom(request, apiUrl, comoAdmin, pessoa, perfis[papel]));
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    context.setDefaultNavigationTimeout(120_000);
    const page = await context.newPage();
    sessoes.set(papel, { context, page });
    if (papel === 'aud') await entrarSemDepartamento(page, pessoa.email);
    else await loginAs(page, pessoa.email, SENHA);
  }
});

test.afterAll(async () => {
  test.setTimeout(300_000);
  try {
    if (documentos.length > 0) await passarAoModo(admin, modo, MODO_USO.RED);
    for (const id of documentos) {
      await comoAdmin('DELETE', `/documents/${id}`, { motivo: 'Fim do e2e' }).catch((erro: unknown) => {
        // 404: o teste já o removeu.
        if (!String(erro).includes(': 404 ')) throw erro;
      });
    }
    if (apiUrl !== '') {
      const nossos = new Set<string>(PAPEIS.map(email));
      for (const pessoa of await comoAdmin<readonly UserDto[]>('GET', '/users')) {
        if (!nossos.has(pessoa.email)) continue;
        await comoAdmin('PATCH', `/users/${pessoa.id}`, { perfilEmpresaId: null, departamentos: [] });
        await comoAdmin('PATCH', `/users/${pessoa.id}/status`, { isActive: false });
      }
    }
  } finally {
    if (modo) await createModeSwitcher(await connectApi(admin.request), ORIGINAL_MODE_FILE).restore();
    for (const { context } of sessoes.values()) await context.close();
    await admin?.close();
  }
});

for (const modoUso of [MODO_USO.GED, MODO_USO.RED]) {
  const ged = modoUso === MODO_USO.GED;
  const cartoes = ged ? CARTOES_GED : CARTOES_RED;
  const gestao = ged ? (['Gestão documental'] as const) : [];
  const excluir = ged ? 'Pedir exclusão' : 'Excluir';

  test(`${modoUso}: o menu e as Configurações de cada perfil`, async () => {
    test.setTimeout(300_000);
    await passarAo(modoUso);
    const tudo = [...ACERVO, 'Protocolo', ...gestao, ...SEMPRE] as const;
    await confereMenu('adm', tudo, cartoes.adm);
    await confereMenu('aud', SEMPRE, cartoes.aud);
    await confereMenu('ges', tudo, cartoes.departamento);
    await confereMenu('pro', [...ACERVO, 'Protocolo', ...SEMPRE], cartoes.departamento);
    await confereMenu('con', [...ACERVO, ...SEMPRE], cartoes.departamento);
    await confereMenu('dois', tudo, cartoes.departamento);

    // No outro departamento, onde só consulta, o menu é o de Consulta.
    const { page } = sessaoDe('dois');
    const tarja = page.getByRole('region', { name: 'Departamento ativo' });
    const trocar = async (nome: string): Promise<void> => {
      await page.goto('/documents');
      await tarja.getByRole('button', { name: 'Trocar departamento' }).click();
      await page.getByRole('list', { name: 'Departamentos' }).getByRole('button', { name: new RegExp(nome) }).click();
      await expect(tarja).toContainText(nome);
    };
    await trocar(rh.nome);
    await confereMenu('dois', [...ACERVO, ...SEMPRE], cartoes.departamento);
    await trocar(fin.nome);
  });

  test(`${modoUso}: no Documento Restrito, cada um vê, edita e exclui o que o perfil permite`, async () => {
    test.setTimeout(420_000);
    await passarAo(modoUso);
    const restrito = await criar(`${modoUso} restrito`, fin.id, { nivelAcesso: 'RESTRITO' });
    const rota = `/documents/${restrito.id}`;
    const comAcesso: readonly Papel[] = ['adm', 'ges', 'pro', 'con', 'dois'];

    expect(await cadaUm(PAPEIS, 'GET', rota)).toEqual({ adm: 200, aud: 404, ges: 200, pro: 200, con: 200, dois: 200 });
    expect(await cadaUm(PAPEIS, 'GET', `${rota}/download`)).toEqual({ adm: 200, aud: 404, ges: 200, pro: 200, con: 200, dois: 200 });
    expect(await cadaUm(PAPEIS, 'GET', `/documents?departamentoId=${fin.id}`)).toEqual({
      adm: 200, aud: 403, ges: 200, pro: 200, con: 200, dois: 200,
    });

    // Recusas primeiro: nada pode mudar.
    expect(await status('con', 'PATCH', rota, { nome: `${NOME} mudado por con` })).toBe(403);
    expect(await status('aud', 'PATCH', rota, { nome: `${NOME} mudado por aud` })).toBe(404);
    const excluirRota = ged ? `${rota}/pedido-exclusao` : rota;
    const metodo = ged ? 'POST' : 'DELETE';
    expect(await status('con', metodo, excluirRota, { motivo: 'e2e' })).toBe(403);
    expect(await status('aud', metodo, excluirRota, { motivo: 'e2e' })).toBe(404);
    const intacto = await comoAdmin<DocumentDto>('GET', rota);
    expect(intacto.nome).toBe(restrito.nome);
    expect(intacto.exclusaoPendente ?? null).toBeNull();

    for (const papel of ['adm', 'ges', 'pro', 'dois'] as const) {
      expect(await status(papel, 'PATCH', rota, { nome: `${restrito.nome} por ${papel}` }), papel).toBe(200);
      expect(await nomeGravado(restrito.id)).toBe(`${restrito.nome} por ${papel}`);
    }
    expect(await status('adm', 'PATCH', rota, { nome: restrito.nome })).toBe(200);

    const gestor = ['Baixar', 'Alterar nível de acesso', 'Alterar classificação'];
    for (const papel of comAcesso.filter((p) => p !== 'pro' && p !== 'con')) {
      await confereAtos(papel, restrito, gestor, [excluir]);
    }
    await confereAtos('pro', restrito, ['Baixar', 'Alterar classificação'], [excluir]);
    await confereAtos('con', restrito, ['Baixar'], []);
    await confereRecusa('aud', rota, 'Documento não encontrado.');

    // Cada perfil que exclui, exclui o seu: no GED pede, no RED manda à Lixeira.
    for (const papel of ['adm', 'ges', 'pro'] as const) {
      const descartavel = await criar(`${modoUso} excluído por ${papel}`, fin.id);
      const alvo = ged ? `/documents/${descartavel.id}/pedido-exclusao` : `/documents/${descartavel.id}`;
      expect(await status(papel, metodo, alvo, { motivo: 'e2e' }), papel).toBe(ged ? 201 : 204);
      if (!ged) expect(await status('adm', 'GET', `/documents/${descartavel.id}`)).toBe(404);
    }
  });

  test(`${modoUso}: protocolar, transferir, Lixeira e telas administrativas, na API e pelo endereço`, async () => {
    test.setTimeout(420_000);
    await passarAo(modoUso);
    expect({
      adm: await protocolar('adm', fin.id),
      aud: await protocolar('aud', fin.id),
      ges: await protocolar('ges', fin.id),
      pro: await protocolar('pro', fin.id),
      con: await protocolar('con', fin.id),
      dois: await protocolar('dois', rh.id),
    }).toEqual({ adm: 201, aud: 403, ges: 201, pro: 201, con: 403, dois: 403 });
    expect((await nomesNaLista(fin.id, 'adm')).filter((n) => /protocolado por (aud|con|dois)$/.test(n))).toEqual([]);

    const aTransferir = await criar(`${modoUso} a transferir`, fin.id);
    const transferir = `/documents/${aTransferir.id}/transferir`;
    // Antes do prazo só com justificativa: sem ela, a recusa não seria a da permissão.
    const justificada = { justificativa: 'Transferência do teste' };
    // No RED a API não mostra a Fase: o que prova que nada mudou é o Documento inteiro, igual.
    const lido = () => comoAdmin<DocumentDto>('GET', `/documents/${aTransferir.id}`);
    const antes = await lido();
    expect(await status('pro', 'PATCH', transferir, justificada)).toBe(403);
    expect(await status('con', 'PATCH', transferir, justificada)).toBe(403);
    expect(await status('aud', 'PATCH', transferir, justificada)).toBe(ged ? 404 : 403);
    expect(await lido()).toEqual(antes);
    expect(await status('ges', 'PATCH', transferir, justificada)).toBe(ged ? 200 : 403);
    if (ged) expect([antes.fase, (await lido()).fase]).toEqual(['CORRENTE', 'INTERMEDIARIA']);
    else expect(await lido()).toEqual(antes);

    expect(await cadaUm(PAPEIS, 'GET', '/users')).toEqual({ adm: 200, aud: 403, ges: 403, pro: 403, con: 403, dois: 403 });
    expect(await cadaUm(PAPEIS, 'GET', '/perfis')).toEqual({ adm: 200, aud: 403, ges: 403, pro: 403, con: 403, dois: 403 });
    expect(await cadaUm(PAPEIS, 'GET', '/audit-logs')).toEqual({ adm: 200, aud: 200, ges: 403, pro: 403, con: 403, dois: 403 });

    const lixeira = 'Você não tem permissão para ver a Lixeira.';
    await confereRecusa('pro', '/documents/lixeira', lixeira);
    await confereRecusa('con', '/documents/lixeira', lixeira);
    await confereRecusa('con', '/documents/upload', 'Você não tem permissão para protocolar documentos.');
    const transferencia = ged ? 'Você não tem permissão para transferir documentos.' : 'Disponível apenas no modo GED';
    await confereRecusa('pro', '/documents/transferencias', transferencia);
    await confereRecusa('con', '/documents/transferencias', transferencia);
    for (const papel of ['aud', 'ges', 'pro', 'con', 'dois'] as const) {
      await confereDesvio(papel, '/admin/users');
      await confereDesvio(papel, '/admin/perfis');
    }
    await confereDesvio('aud', '/documents');
    await confereDesvio('con', '/admin/audit-logs');
    // O Auditor, sem departamento, abre a Auditoria.
    await sessaoDe('aud').page.goto('/admin/audit-logs');
    await expect(sessaoDe('aud').page.getByRole('heading', { level: 1, name: /Auditoria/ })).toBeVisible();
  });

  test(`${modoUso}: em outro departamento, sem perfil nele só o Público; com Consulta, só ler`, async () => {
    test.setTimeout(300_000);
    await passarAo(modoUso);
    const restrito = await criar(`${modoUso} restrito do RH`, rh.id, { nivelAcesso: 'RESTRITO' });
    const publico = await criar(`${modoUso} público do RH`, rh.id, { nivelAcesso: 'PUBLICO' });
    const semRh: readonly Papel[] = ['aud', 'ges', 'pro', 'con'];

    expect(await cadaUm(PAPEIS, 'GET', `/documents/${restrito.id}`)).toEqual({
      adm: 200, aud: 404, ges: 404, pro: 404, con: 404, dois: 200,
    });
    for (const papel of [...semRh, 'dois'] as const) {
      expect(await status(papel, 'GET', `/documents/${publico.id}`), papel).toBe(200);
      expect(await status(papel, 'GET', `/documents/${publico.id}/download`), papel).toBe(200);
      expect(await status(papel, 'PATCH', `/documents/${publico.id}`, { nome: `${NOME} mudado` }), papel).toBe(403);
    }
    expect(await status('dois', 'GET', `/documents/${restrito.id}/download`)).toBe(200);
    expect(await status('dois', 'PATCH', `/documents/${restrito.id}`, { nome: `${NOME} mudado` })).toBe(403);
    expect(await nomeGravado(publico.id)).toBe(publico.nome);
    expect(await nomeGravado(restrito.id)).toBe(restrito.nome);

    await confereAtos('dois', restrito, ['Baixar'], []);
    await confereRecusa('con', `/documents/${restrito.id}`, 'Documento não encontrado.');
  });

  test(`${modoUso}: o compartilhado entra nas listas dos dois departamentos, e o perfil vale conforme o tipo`, async () => {
    test.setTimeout(420_000);
    await passarAo(modoUso);
    const nome = `${modoUso} compartilhado`;
    const compartilhado = await criar(nome, rh.id, {
      nivelAcesso: 'RESTRITO', 'departamentosAdicionais[0][departamentoId]': fin.id,
    });
    const rota = `/documents/${compartilhado.id}`;
    const excluirRota = ged ? `${rota}/pedido-exclusao` : rota;
    const metodo = ged ? 'POST' : 'DELETE';
    const doFin: readonly Papel[] = ['ges', 'pro', 'con'];
    const conferirAcesso = async (): Promise<void> => {
      expect(await cadaUm(PAPEIS, 'GET', rota)).toEqual({ adm: 200, aud: 404, ges: 200, pro: 200, con: 200, dois: 200 });
      expect(await cadaUm(PAPEIS, 'GET', `${rota}/download`)).toEqual({ adm: 200, aud: 404, ges: 200, pro: 200, con: 200, dois: 200 });
      for (const papel of [...doFin, 'adm', 'dois'] as const) {
        expect(await nomesNaLista(fin.id, papel), papel).toContain(nome);
      }
      for (const papel of ['adm', 'dois'] as const) expect(await nomesNaLista(rh.id, papel), papel).toContain(nome);
      expect(await cadaUm(doFin, 'GET', `/documents?departamentoId=${rh.id}`)).toEqual({ ges: 403, pro: 403, con: 403 });
      // Excluir é só do departamento dono.
      for (const papel of [...doFin, 'dois'] as const) {
        expect(await status(papel, metodo, excluirRota, { motivo: 'e2e' }), papel).toBe(403);
      }
    };

    // Leitura: ver e baixar.
    await conferirAcesso();
    for (const papel of [...doFin, 'dois'] as const) {
      expect(await status(papel, 'PATCH', rota, { nome: `${NOME} mudado` }), papel).toBe(403);
    }
    expect(await nomeGravado(compartilhado.id)).toBe(compartilhado.nome);
    for (const papel of doFin) await confereAtos(papel, compartilhado, ['Baixar'], []);

    const { page } = sessaoDe('con');
    await page.goto(`/documents?view=documentos&q=${encodeURIComponent(compartilhado.nome)}`);
    const linhas = page.getByRole('main').locator('tbody').getByRole('row');
    await expect(linhas).toHaveCount(1);
    await expect(linhas).toContainText(`Compartilhado por ${rh.nome}`);

    // Edição: o perfil que a pessoa tem no departamento adicional.
    await comoAdmin('PATCH', rota, { departamentosAdicionais: [{ departamentoId: fin.id, tipo: 'EDICAO' }] });
    await conferirAcesso();
    expect(await status('con', 'PATCH', rota, { nome: `${NOME} mudado por con` })).toBe(403);
    expect(await nomeGravado(compartilhado.id)).toBe(compartilhado.nome);
    for (const papel of ['ges', 'pro', 'dois'] as const) {
      expect(await status(papel, 'PATCH', rota, { nome: `${compartilhado.nome} por ${papel}` }), papel).toBe(200);
      expect(await nomeGravado(compartilhado.id)).toBe(`${compartilhado.nome} por ${papel}`);
    }
    await comoAdmin('PATCH', rota, { nome: compartilhado.nome });
    await confereAtos('ges', compartilhado, ['Baixar', 'Alterar classificação'], []);
    await confereAtos('pro', compartilhado, ['Baixar', 'Alterar classificação'], []);
    await confereAtos('con', compartilhado, ['Baixar'], []);
  });

  test(`${modoUso}: o Sigiloso só abre a quem foi liberado, e deixa de abrir quando a liberação sai`, async () => {
    test.setTimeout(300_000);
    await passarAo(modoUso);
    const sigiloso = await criar(`${modoUso} sigiloso`, fin.id, { nivelAcesso: 'SIGILOSO', 'accessUserIds[0]': superId });
    const rota = `/documents/${sigiloso.id}`;
    const ninguem = { adm: 404, aud: 404, ges: 404, pro: 404, con: 404, dois: 404 };
    const liberar = (papeis: readonly Papel[]) => ({
      nivelAcesso: 'SIGILOSO',
      accessUserIds: [superId, ...papeis.map(idDe)],
    });

    expect(await cadaUm(PAPEIS, 'GET', rota)).toEqual(ninguem);
    expect(await status('ges', 'PATCH', rota, liberar(['ges']))).toBe(404);
    expect(await nomesNaLista(fin.id, 'con')).not.toContain(`${modoUso} sigiloso`);
    await confereRecusa('con', rota, 'Documento não encontrado.');

    // Liberado, o Gestor documental libera a Consulta.
    await comoAdmin('PATCH', rota, liberar(['ges']));
    expect(await status('ges', 'PATCH', rota, liberar(['ges', 'con', 'aud']))).toBe(200);
    expect(await cadaUm(PAPEIS, 'GET', rota)).toEqual({ ...ninguem, ges: 200, con: 200, aud: 200 });
    // A liberação inclui baixar, também a quem não tem perfil em departamento nenhum; editar, não.
    expect(await status('aud', 'GET', `${rota}/download`)).toBe(200);
    expect(await status('aud', 'PATCH', rota, { nome: `${NOME} mudado` })).toBe(403);
    expect(await status('con', 'GET', `${rota}/download`)).toBe(200);
    expect(await status('con', 'PATCH', rota, { nome: `${NOME} mudado` })).toBe(403);
    expect(await nomesNaLista(fin.id, 'con')).toContain(`${modoUso} sigiloso`);
    // O Auditor, sem departamento, o abre pelo link, só para ler.
    for (const papel of ['con', 'aud'] as const) await confereAtos(papel, sigiloso, ['Baixar'], []);

    expect(await status('ges', 'PATCH', rota, liberar(['ges']))).toBe(200);
    expect(await cadaUm(PAPEIS, 'GET', rota)).toEqual({ ...ninguem, ges: 200 });
    expect(await status('con', 'GET', `${rota}/download`)).toBe(404);
    expect(await status('aud', 'GET', `${rota}/download`)).toBe(404);
    for (const papel of ['con', 'aud'] as const) await confereRecusa(papel, rota, 'Documento não encontrado.');
  });
}

test('sair em uma aba leva a outra aba do mesmo navegador ao login', async () => {
  test.setTimeout(240_000);
  const { context, page } = sessaoDe('con');
  const outra = await context.newPage();
  await outra.goto('/documents');
  await expect(outra.getByRole('main')).toBeVisible();

  await page.bringToFront();
  await page.goto('/documents');
  await page.locator('aside:visible').getByRole('button', { name: email('con') }).click();
  await page.getByRole('menuitem', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login/);

  await outra.bringToFront();
  await expect(outra).toHaveURL(/\/login/, { timeout: 30_000 });
  await outra.close();
});
