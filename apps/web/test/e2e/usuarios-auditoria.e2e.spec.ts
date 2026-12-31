import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Locator, type Page, type Request } from '@playwright/test';
import { MODO_USO, PERFIL_PRONTO, type DepartmentListItemDto, type UserDto } from '@ged/types';
import { THEME_MODES } from '@ged/utils';

import { pedirPelaSessao } from './support/api';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { darPerfis } from './support/perfis';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { measureOverflow } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Usuários e Auditoria com cliques reais, pelo Super Admin. O teste muda o próprio nome, os perfis
 * de outro usuário (`E2E_USER_EMAIL`) e o Modo de uso, e devolve os três no fim, mesmo com falha.
 * Precisa de dois departamentos ativos. Ficam só os registros de Auditoria desses atos. Faz um login.
 */

test.describe.configure({ mode: 'serial' });

const OUTRO_EMAIL = process.env['E2E_USER_EMAIL'] ?? '';
const CODIGO = /\b[A-Z]+_[A-Z_]+\b|\b[a-z_]+\.[a-z_]+ed\b|AlertTriangle|FileText/;

let context: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';
let eu: UserDto;
let outro: UserDto;
let ativos: readonly DepartmentListItemDto[] = [];
const desfazer: (() => Promise<unknown>)[] = [];

const pedir = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
  pedirPelaSessao<T>(context, apiUrl + rota, { method, data });

const linhaDe = (nome: string) =>
  page.getByRole('table', { name: 'Usuários do sistema' }).getByRole('row').filter({ hasText: nome });

/** Na barra lateral completa, o botão traz o nome e o e-mail. */
const menuDoNome = () => page.getByRole('button', { name: eu.email }).filter({ visible: true });

async function acaoDe(nome: string, acao: string): Promise<void> {
  await linhaDe(nome).getByRole('button', { name: `Ações de ${nome}`, exact: true }).click();
  await page.getByRole('menuitem', { name: acao, exact: true }).click();
}

/** Contraste e largura como está, nas quatro larguras e nos dois Temas, com os prints. */
async function medir(nome: string, corpo?: Locator): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await page.addStyleTag({
    content: `nextjs-portal, [data-sonner-toaster] { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const theme of THEME_MODES) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      const caso = `usuarios-auditoria-${nome}--${width}--${theme}`;
      expect(await measureOverflow(page), caso).toBeNull();
      if (corpo) expect(await corpo.evaluate((el) => el.scrollWidth - el.clientWidth), caso).toBeLessThanOrEqual(1);
      const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `${caso}.png`) });
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.skip(OUTRO_EMAIL === '', 'Requer E2E_USER_EMAIL no ambiente');
  test.setTimeout(240_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultNavigationTimeout(120_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  const conexao = await connectApi(context.request);
  apiUrl = conexao.url;
  if (!['localhost', '127.0.0.1'].includes(new URL(apiUrl).hostname)) {
    throw new Error(`Este teste grava dados e só roda contra uma API local; esta é ${apiUrl}.`);
  }
  modo = createModeSwitcher(conexao, ORIGINAL_MODE_FILE);
  await modo.restore();

  const usuarios = await pedir<readonly UserDto[]>('GET', '/users');
  const achar = (email: string | undefined) => {
    const usuario = usuarios.find((u) => u.email === email);
    if (!usuario) throw new Error(`Usuário ${email} não encontrado.`);
    return usuario;
  };
  eu = achar(process.env['SEED_ADMIN_EMAIL']);
  outro = achar(OUTRO_EMAIL);
  ativos = (await pedir<readonly DepartmentListItemDto[]>('GET', '/departments')).filter((d) => d.isActive);
  if (ativos.length < 2) throw new Error('O teste precisa de dois departamentos ativos.');
});

test.afterAll(async () => {
  try {
    for (const volta of desfazer.reverse()) await volta();
  } finally {
    await modo?.restore();
    await context?.close();
  }
});

/** Um campo de perfil, pelo nome do lugar, e a opção dele. */
const campo = (escopo: Page | Locator, lugar: string) => escopo.getByRole('button', { name: lugar, exact: true });
async function escolher(escopo: Page | Locator, lugar: string, perfil: string): Promise<void> {
  await campo(escopo, lugar).click();
  await escopo.getByRole('option', { name: perfil, exact: true }).click();
}

for (const modoUso of [MODO_USO.RED, MODO_USO.GED]) {
  test(`${modoUso}: o cadastro mostra o que cada perfil permite, com as palavras do modo`, async () => {
    test.setTimeout(240_000);
    await passarAoModo(context, modo, modoUso);
    await page.goto('/admin/users/new');
    await escolher(page, 'Perfil da empresa', 'Auditor');
    await expect(page.getByText('Permite: Consultar Auditoria.')).toBeVisible();
    await escolher(page, ativos[0].nome, 'Gestor documental');
    const resumo = page.getByRole('listitem').filter({ has: campo(page, ativos[0].nome) });
    await expect(resumo).toContainText(modoUso === MODO_USO.RED ? 'Definir categoria' : 'Classificar');
    await expect(resumo.getByText('Transferir e recolher')).toHaveCount(modoUso === MODO_USO.RED ? 0 : 1);

    await expect(page.locator('main')).not.toContainText(CODIGO);
    await campo(page, ativos[1].nome).scrollIntoViewIfNeeded();
    await medir(`cadastro-${modoUso.toLowerCase()}`);
  });
}

test('um cadastro recusado avisa e mantém o que foi digitado, sem erro solto na página', async () => {
  test.setTimeout(120_000);
  const erros: string[] = [];
  const anotar = (erro: Error) => erros.push(erro.message);
  page.on('pageerror', anotar);
  await page.goto('/admin/users/new');
  await page.getByLabel('Nome', { exact: true }).fill('Repetida');
  await page.getByLabel('Sobrenome').fill('de Teste');
  await page.getByLabel('E-mail').fill(outro.email);
  await escolher(page, ativos[0].nome, 'Consulta');
  await page.getByRole('button', { name: 'Criar Usuário' }).click();

  await expect(page.locator('[data-sonner-toast]').first()).toContainText(/e-mail/i);
  await expect(page.getByLabel('E-mail')).toHaveValue(outro.email);
  await expect(campo(page, ativos[0].nome)).toContainText('Consulta');
  expect(erros).toEqual([]);
  page.off('pageerror', anotar);
});

test('dar, trocar e retirar perfis pela janela vale na hora e fica na Auditoria', async () => {
  test.setTimeout(240_000);
  const [primeiro, segundo] = ativos;
  desfazer.push(
    await darPerfis(pedir, outro.email, {
      perfilEmpresaId: null,
      departamentos: [{ departamentoId: primeiro.id, perfilId: PERFIL_PRONTO.CONSULTA }],
    }),
  );
  await page.goto('/admin/users');
  await acaoDe(outro.name, 'Editar usuário');
  const janela = page.getByRole('dialog', { name: 'Editar Usuário' });
  await escolher(janela, 'Perfil da empresa', 'Auditor');
  await escolher(janela, primeiro.nome, 'Protocolista');
  await escolher(janela, segundo.nome, 'Consulta');
  await medir('perfis', janela.locator('[data-dialog-body]'));
  await janela.getByRole('button', { name: 'Salvar' }).click();
  await expect(janela).toHaveCount(0);
  await expect(linhaDe(outro.name)).toContainText('Auditor');
  await expect(linhaDe(outro.name)).toContainText(`${primeiro.nome}: Protocolista`);
  await expect(linhaDe(outro.name)).toContainText(`${segundo.nome}: Consulta`);

  // Pela tela de detalhe, retirar.
  await page.goto(`/admin/users/${outro.id}`);
  await page.getByRole('button', { name: 'Perfis', exact: true }).click();
  await escolher(page, 'Perfil da empresa', 'Nenhum');
  await escolher(page, segundo.nome, 'Sem acesso');
  await page.getByRole('button', { name: 'Salvar perfis' }).click();
  await expect(page.getByText('Usuário atualizado com sucesso!').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Salvar perfis' })).toBeDisabled();
  const depois = await pedir<UserDto>('GET', `/users/${outro.id}`);
  expect([depois.perfilEmpresa, depois.departamentos]).toEqual([
    null,
    [{ departamentoId: primeiro.id, perfil: { id: PERFIL_PRONTO.PROTOCOLISTA, nome: 'Protocolista' } }],
  ]);
  await medir('aba-perfis');

  await page.goto('/admin/audit-logs');
  const registros = page.getByRole('table', { name: 'Registros de auditoria' });
  for (const ato of ['Deu perfil a usuário', 'Trocou perfil de usuário', 'Retirou perfil de usuário']) {
    await expect(registros.getByRole('row').filter({ hasText: ato }).first()).toBeVisible();
  }
  const troca = registros.getByRole('row').filter({ hasText: 'Trocou perfil de usuário' }).first();
  await expect(troca.getByRole('cell').nth(3)).toContainText(outro.name);
  await expect(troca.getByRole('cell').nth(4)).toContainText(eu.name);
  await troca.getByText('Trocou perfil de usuário', { exact: true }).last().click();
  const registro = page.getByRole('dialog', { name: 'Detalhes do registro' });
  await expect(registro.getByRole('table', { name: 'Alterações' })).toContainText('Consulta');
  await expect(registro.getByRole('table', { name: 'Alterações' })).toContainText('Protocolista');
  await expect(registro).toContainText(primeiro.nome);
  await page.keyboard.press('Escape');
});

test('a ficha da pessoa pede só os dados pessoais, sem endereços nem telefones', async () => {
  test.setTimeout(240_000);
  const pedidos: string[] = [];
  const anotar = (pedido: Request) => pedidos.push(new URL(pedido.url()).pathname);
  page.on('request', anotar);
  await page.goto(`/admin/users/${outro.id}`);
  await expect(page.getByRole('heading', { name: 'Dados Pessoais' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('main')).not.toContainText(/endereço|telefone/i);
  expect(pedidos.filter((rota) => /address|phone|endereco|telefone/.test(rota))).toEqual([]);
  page.off('request', anotar);
  await medir('dados-pessoais');
});

test('o que não se pode dar nem retirar aparece desabilitado, com o motivo', async () => {
  test.setTimeout(240_000);
  // Com os perfis prontos, um Administrador pode dar todos: a falta vem só na resposta.
  await page.route(/\/perfis\/concessao$/, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          headers: { 'access-control-allow-origin': '*' },
          json: {
            success: true,
            data: {
              empresa: { [PERFIL_PRONTO.ADMINISTRADOR]: ['ACESSAR_TODOS_DEPARTAMENTOS', 'EDITAR_CONFIGURACOES'] },
              departamentos: { [ativos[1].id]: {} },
              demaisDepartamentos: {
                [PERFIL_PRONTO.PROTOCOLISTA]: ['EXCLUIR'],
                [PERFIL_PRONTO.GESTOR_DOCUMENTAL]: ['EXCLUIR', 'CLASSIFICAR', 'GERENCIAR_NIVEL_ACESSO', 'ACESSAR_SIGILOSOS'],
              },
            },
          },
        })
      : route.fallback(),
  );
  await page.goto('/admin/users');
  await acaoDe(outro.name, 'Editar usuário');
  const janela = page.getByRole('dialog', { name: 'Editar Usuário' });
  // O perfil gravado no primeiro departamento é o Protocolista, que não pode ser retirado.
  await expect(campo(janela, ativos[0].nome)).toBeDisabled();
  await expect(janela).toContainText('Só muda este perfil quem tem as permissões dele. Você não tem "Excluir".');

  await campo(janela, 'Perfil da empresa').click();
  const administrador = janela.getByRole('option', { name: /^Administrador/ });
  await expect(administrador).toContainText('Você não tem "Acessar todos os departamentos"');
  await administrador.click({ force: true });
  await expect(administrador).toBeVisible(); // não escolheu nem fechou
  await medir('sem-poder-dar', janela.locator('[data-dialog-body]'));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(janela).toHaveCount(0);
  await page.unroute(/\/perfis\/concessao$/);
});

test('a lista reconhece quem entrou, que muda o próprio nome mas não se desativa nem se exclui', async () => {
  test.setTimeout(120_000);
  desfazer.push(() => pedir('PATCH', `/users/${eu.id}`, { name: eu.name }));
  await page.goto('/admin/users');
  await expect(linhaDe('(você)')).toContainText(eu.email);
  await linhaDe('(você)').getByRole('button', { name: /^Ações de / }).click();
  for (const acao of ['Desativar usuário', 'Excluir usuário']) {
    await expect(page.getByRole('menuitem', { name: acao })).toHaveAttribute('aria-disabled', 'true');
  }

  const novo = `${eu.name} E2E`;
  await page.getByRole('menuitem', { name: 'Editar usuário' }).click();
  const janela = page.getByRole('dialog', { name: 'Editar Usuário' });
  await expect(campo(janela, 'Perfil da empresa')).toBeDisabled();
  await expect(janela).toContainText('O Super Admin é da Systa: tem acesso a tudo e não recebe perfis.');
  await janela.getByLabel('Nome completo').fill(novo);
  await janela.getByRole('button', { name: 'Salvar' }).click();
  await expect(janela).toHaveCount(0);
  await expect(menuDoNome()).toContainText(novo);

  // De volta pela tela de detalhe, que também precisa aceitar o próprio usuário.
  await page.goto(`/admin/users/${eu.id}`);
  await page.getByRole('button', { name: 'Credenciais' }).click();
  await expect(page.getByRole('button', { name: 'Desativar' })).toBeDisabled();
  await page.getByLabel('Nome').fill(eu.name);
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('heading', { level: 1, name: eu.name, exact: true })).toBeVisible();
  await expect(menuDoNome()).toContainText(eu.name);
  await expect(menuDoNome()).not.toContainText(novo);
});

test('a lista mostra os departamentos, com os demais a pedido', async () => {
  test.setTimeout(240_000);
  await page.goto('/admin/users');
  await expect(linhaDe(outro.name)).toContainText(`${ativos[0].nome}: Protocolista`);
  await expect(linhaDe('(você)')).toContainText('Todos');

  // Um usuário com muitos departamentos, um deles inativo e de nome longo: só na resposta.
  const muitos = Array.from({ length: 6 }, (_, i) => ({
    ...ativos[0], id: `d${i}`, isActive: i !== 0, nome: i === 0 ? `Almoxarifado ${'central'.repeat(6)}` : `Setor ${i}`,
  }));
  const headers = { 'access-control-allow-origin': '*' };
  await page.route(/:\d+\/departments$/, (route) =>
    route.request().method() === 'GET' ? route.fulfill({ headers, json: { success: true, data: muitos } }) : route.fallback(),
  );
  await page.route(/:\d+\/users$/, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          headers,
          json: {
            success: true,
            data: [
              eu,
              {
                ...outro,
                isActive: true,
                departamentos: muitos.map(({ id }) => ({
                  departamentoId: id,
                  perfil: { id: PERFIL_PRONTO.GESTOR_DOCUMENTAL, nome: 'Gestor documental' },
                })),
              },
            ],
          },
        })
      : route.fallback(),
  );
  await page.goto('/admin/users');
  await expect(linhaDe(outro.name)).toContainText('(inativo)');
  await expect(linhaDe(outro.name)).not.toContainText('Setor 5');
  await linhaDe(outro.name).getByRole('button', { name: `Mais 3 departamentos de ${outro.name}` }).click();
  await expect(linhaDe(outro.name)).toContainText('Setor 5');
  await medir('departamentos');
  await page.unroute(/:\d+\/departments$/);
  await page.unroute(/:\d+\/users$/);
});

test('a Auditoria mostra em português o que acabou de ser feito, e o que mudou numa janela', async () => {
  test.setTimeout(240_000);
  await page.goto('/admin/audit-logs');
  const registros = page.getByRole('table', { name: 'Registros de auditoria' });
  await expect(registros.getByRole('button').first()).toBeVisible();
  for (const linha of await registros.locator('tbody').getByRole('row').all()) {
    await expect(linha.getByRole('cell').nth(1)).not.toHaveText(CODIGO);
  }

  // O último registro de mudança de nome é o da volta: do nome de teste para o original.
  await registros.getByRole('row').filter({ hasText: 'Alterou usuário' }).first().getByText('Alterou usuário', { exact: true }).last().click();
  const janela = page.getByRole('dialog', { name: 'Detalhes do registro' });
  const mudanca = janela.getByRole('table', { name: 'Alterações' }).locator('tbody').getByRole('row');
  await expect(mudanca).toHaveCount(1);
  await expect(mudanca.getByRole('cell')).toHaveText([/Nome$/, new RegExp(`${eu.name} E2E$`), new RegExp(`${eu.name}$`)]);
  await expect(janela.getByRole('region', { name: 'Sem alteração' })).toContainText(eu.email);
  await medir('registro', janela.locator('[data-dialog-body]'));
  await page.keyboard.press('Escape');

  await page.getByLabel('Código da ação').fill('RETIRAR_PERFIL');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(registros.locator('tbody').getByRole('row').first()).toContainText('Retirou perfil de usuário');
  await expect(registros.getByRole('row').filter({ hasText: 'Entrou no sistema' })).toHaveCount(0);
});
