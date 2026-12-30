import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { ESCOPO, type Escopo, type PerfilDto } from '@ged/types';

import { pedirPelaSessao } from './support/api';
import { simularRegistros } from './support/janelas-admin';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { API_URL } from './support/visual-api';

/**
 * Tabela base (`ListTable`) nas telas de administração, com clique, toque e teclado reais: forma
 * de cartão abaixo de 768 px, menu de ações e os estados de espera, vazio e erro. Nada é gravado.
 * Precisa do modo GED e dos dados de exemplo: departamentos, Classes, uma assinatura e um segundo usuário.
 */

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

interface Tabela {
  readonly rota: string;
  readonly nome: string;
  readonly campos: readonly string[];
  /** Depois dos `campos`, uma coluna por perfil deste escopo: a empresa cria, renomeia e remove perfis. */
  readonly perfis?: Escopo;
  readonly acoes: boolean;
}

const TABELAS: readonly Tabela[] = [
  { rota: '/admin/departamentos', nome: 'Departamentos', campos: ['Nome', 'Sigla', 'Responsável', 'Usuários', 'Documentos', 'Descrição', 'Status'], acoes: true },
  { rota: '/admin/perfis', nome: 'Perfis da empresa', campos: ['Perfil', 'Quem tem'], acoes: true },
  { rota: '/admin/perfis', nome: 'Permissões dos perfis da empresa', campos: ['Permissão'], perfis: ESCOPO.EMPRESA, acoes: false },
  { rota: '/admin/perfis', nome: 'Permissões dos perfis do departamento', campos: ['Permissão'], perfis: ESCOPO.DEPARTAMENTO, acoes: false },
  { rota: '/admin/tipos-documentais', nome: 'Tipos documentais', campos: ['Nome', 'Descrição', 'Status'], acoes: true },
  { rota: '/documents/temporalidade', nome: 'Tabela de Temporalidade', campos: ['Classe', 'Fase Corrente', 'Fase Intermediária', 'Destinação', 'Base legal', 'Versão vigente'], acoes: true },
  { rota: '/admin/users', nome: 'Usuários do sistema', campos: ['Usuário', 'Perfil da empresa', 'Departamentos', 'Último acesso', 'Status'], acoes: true },
  { rota: '/admin/audit-logs', nome: 'Registros de auditoria', campos: ['Data', 'Ação', 'Tipo de item', 'ID do item', 'ID do usuário', 'IP', 'Alterações'], acoes: false },
  { rota: '/admin/logs', nome: 'Erros registrados', campos: ['Data', 'Origem', 'Nível', 'Status', 'Mensagem', 'Usuário'], acoes: true },
  { rota: '/admin/assinatura', nome: 'Histórico de Pagamentos', campos: ['Data do Pagamento', 'Valor', 'Próx. Vencimento', 'Obs.'], acoes: false },
  { rota: '/sobre', nome: 'Dependências Principais', campos: ['Pacote', 'Versão', 'Licença'], acoes: false },
];

const PAGAMENTO = {
  id: 'p1', subscriptionId: 's1', valor: '1500.00', paidAt: '2026-06-15', nextBillingDate: '2026-07-15',
  notes: `Nota ${'x'.repeat(90)}`, createdAt: '2026-06-15T12:00:00Z',
};

async function nomesDosPerfis(escopo: Escopo): Promise<readonly string[]> {
  const perfis = await pedirPelaSessao<readonly PerfilDto[]>(context, `${API_URL}/perfis`, { method: 'GET' });
  return perfis.filter((perfil) => perfil.escopo === escopo).map(({ nome }) => nome);
}

const tabela = (nome: string) => page.getByRole('table', { name: nome, exact: true });
const linhas = (nome: string) => tabela(nome).locator('tbody').getByRole('row');
const menu = () => page.getByRole('menu');
const menuDe = (item: string | RegExp) => page.locator('main').getByRole('button', { name: item });
const rolagemLateral = () =>
  page.evaluate(() => {
    const main = document.querySelector('main');
    const raiz = document.documentElement;
    return Math.max(raiz.scrollWidth - raiz.clientWidth, main ? main.scrollWidth - main.clientWidth : 0);
  });

async function irPara(rota: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(rota);
}

/** Responde uma lista no lugar da API; `undefined` nunca responde. */
async function responder(rota: RegExp, resposta?: { status: number; json: unknown }): Promise<void> {
  await page.route(rota, (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return resposta
      ? route.fulfill({ ...resposta, headers: { 'access-control-allow-origin': '*' } })
      : undefined;
  });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ hasTouch: true });
  context.setDefaultNavigationTimeout(120_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  await simularRegistros(page);
  await responder(/\/subscription\/payments$/, { status: 200, json: { success: true, data: [PAGAMENTO] } });
});

test.afterAll(async () => {
  await context?.close();
});

for (const { rota, nome, campos: fixos, perfis, acoes } of TABELAS) {
  test(`${nome}: cartões com todos os campos no celular, tabela a partir de 768 px`, async () => {
    test.setTimeout(150_000);
    const campos = [...fixos, ...(perfis ? await nomesDosPerfis(perfis) : [])];
    for (const width of [375, 767, 768, 1024]) {
      await irPara(rota, width);
      const linha = linhas(nome).first();
      await expect(linha).toBeVisible({ timeout: 30_000 });
      const ehCartao = width < 768;

      const visiveis = await linha.getByRole('cell').evaluateAll((celulas) =>
        celulas.flatMap((td) => {
          const rotulo = td.querySelector<HTMLElement>(':scope > span:first-child');
          return rotulo && rotulo.getClientRects().length > 0 ? [rotulo.innerText] : [];
        }),
      );
      expect(visiveis).toEqual(ehCartao ? [...campos] : []);
      const cabecalho = await tabela(nome).getByRole('columnheader').allInnerTexts();
      expect(cabecalho.map((texto) => texto.toLowerCase())).toEqual(
        ehCartao ? [] : [...campos, ...(acoes ? ['Ações'] : [])].map((texto) => texto.toLowerCase()),
      );

      // Nada sai do cartão nem empurra a página, e o fundo é sólido.
      if (ehCartao) expect(await linha.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      expect(await rolagemLateral()).toBeLessThanOrEqual(0);
      // Lista mais larga que a tela: a coluna de ações fica à vista, e a borda diz que há mais.
      if (acoes) {
        const [celula, moldura] = [await linha.getByRole('cell').last().boundingBox(), await tabela(nome).locator('..').boundingBox()];
        expect((celula?.x ?? 0) + (celula?.width ?? Infinity)).toBeLessThanOrEqual((moldura?.x ?? 0) + (moldura?.width ?? 0) + 1);
      }
      if (!ehCartao) {
        const moldura = tabela(nome).locator('..');
        const escondido = () => moldura.evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft > 1);
        // A sombra ao lado das ações só é desenhada enquanto houver coluna escondida.
        const sombra = () => linha.getByRole('cell').last().evaluate((el) => {
          const { content, opacity } = getComputedStyle(el, '::before');
          return content !== 'none' && opacity !== '0';
        });
        const esconde = await escondido();
        await expect(moldura).toHaveAttribute('data-mais-colunas', String(esconde));
        if (acoes) await expect.poll(sombra, `sombra a ${width} px`).toBe(esconde);
        await moldura.evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
        await expect(moldura).toHaveAttribute('data-mais-colunas', 'false');
        if (acoes) await expect.poll(sombra, `sombra no fim da rolagem, a ${width} px`).toBe(false);
        await moldura.evaluate((el) => el.scrollTo({ left: 0 }));
      }
      const fundo = await (ehCartao ? linha : tabela(nome).locator('..')).evaluate((el) => {
        const { backgroundColor, backdropFilter } = getComputedStyle(el);
        return { backgroundColor, backdropFilter };
      });
      expect(fundo.backdropFilter).toBe('none');
      expect(fundo.backgroundColor).not.toMatch(/rgba\(.*, 0(\.\d+)?\)|\/ 0/);
    }
  });
}

for (const width of [375, 1024]) {
  test(`menu de ações com clique, toque e teclado (${width} px)`, async () => {
    test.setTimeout(90_000);
    await irPara('/admin/departamentos', width);
    const gatilho = menuDe(/^Ações de /).last(); // o último da lista é o que mais arrisca sair da tela
    const alvo = await gatilho.boundingBox();
    expect(Math.min(alvo?.width ?? 0, alvo?.height ?? 0)).toBeGreaterThanOrEqual(44);

    await gatilho.tap();
    await expect(menu()).toBeInViewport({ ratio: 1 });
    const itens = menu().getByRole('menuitem');
    await expect(itens).toHaveText(['Editar', 'Remover']);
    await expect(menu().getByRole('separator')).toHaveCount(1);
    for (const item of await itens.all()) {
      expect((await item.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    await page.mouse.click(5, 300);
    await expect(menu()).toHaveCount(0);

    await gatilho.focus();
    await page.keyboard.press('Enter');
    await expect(itens.first()).toBeFocused();
    await page.keyboard.press('End');
    await expect(itens.last()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(gatilho).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const janela = page.getByRole('dialog', { name: 'Editar Departamento' });
    await expect(janela).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(janela).toHaveCount(0);
    await expect(gatilho).toBeFocused();
  });
}

test('ação desabilitada mostra o motivo, recebe foco e não age', async () => {
  await irPara('/admin/users', 375);
  await expect(linhas('Usuários do sistema').first().getByRole('button')).toBeVisible();
  await linhas('Usuários do sistema').filter({ hasText: '(você)' }).getByRole('button').click();
  const excluir = menu().getByRole('menuitem', { name: 'Excluir usuário' });
  await expect(menu().getByText('Você não pode excluir o próprio usuário.')).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('End');
  await expect(excluir).toBeFocused();
  await page.keyboard.press('Enter');
  await excluir.click({ force: true });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Escape');
});

test('a ação que é um link leva à página', async () => {
  test.setTimeout(90_000);
  await irPara('/admin/users', 1024);
  await menuDe(/^Ações de /).first().click();
  await menu().getByRole('menuitem', { name: 'Ver detalhes' }).click();
  await page.waitForURL(/\/admin\/users\/[0-9a-f-]{36}$/, { timeout: 60_000 });
});

for (const width of [375, 1024]) {
  test(`a linha da Auditoria abre por clique e por teclado e recebe o foco de volta (${width} px)`, async () => {
    await irPara('/admin/audit-logs', width);
    const linha = linhas('Registros de auditoria').first();
    const botao = linha.getByRole('button');
    const janela = page.getByRole('dialog', { name: 'Detalhes do registro' });
    const abrir: readonly (() => Promise<void>)[] = [
      () => linha.getByText('10.0.0.1').click(),
      async () => {
        await botao.focus();
        await page.keyboard.press('Enter');
      },
    ];
    for (const acao of abrir) {
      await acao();
      await expect(janela).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(janela).toHaveCount(0);
      await expect(botao).toBeFocused();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    }
  });
}

test('carregando, vazio e erro ocupam a mesma moldura nas duas formas', async () => {
  test.setTimeout(120_000);
  const rota = /:\d+\/departments(\?|$)/;
  const moldura = async (alvo: Locator) => {
    const caixa = await alvo.boundingBox();
    return { x: caixa?.x, width: caixa?.width };
  };
  for (const width of [375, 1024]) {
    const medidas: unknown[] = [];
    await responder(rota);
    await irPara('/admin/departamentos', width);
    await expect(tabela('Departamentos')).toHaveAttribute('aria-busy', 'true');
    await expect(page.getByText('Carregando…')).toBeAttached();
    medidas.push(await moldura(tabela('Departamentos').locator('tbody tr').first()));
    await page.unroute(rota);

    await responder(rota, { status: 200, json: { success: true, data: [] } });
    await irPara('/admin/departamentos', width);
    await expect(tabela('Departamentos').getByText('Nenhum departamento cadastrado.')).toBeVisible();
    medidas.push(await moldura(linhas('Departamentos').first()));
    await page.unroute(rota);

    await responder(rota, { status: 500, json: { success: false, error: { code: 'X', message: 'Falha', statusCode: 500 } } });
    await irPara('/admin/departamentos', width);
    await expect(tabela('Departamentos').getByRole('alert')).toHaveText('Erro ao carregar departamentos.', { timeout: 20_000 });
    medidas.push(await moldura(linhas('Departamentos').first()));
    await page.unroute(rota);

    await irPara('/admin/departamentos', width);
    await expect(linhas('Departamentos').first().getByRole('button')).toBeVisible();
    medidas.push(await moldura(linhas('Departamentos').first()));
    expect(new Set(medidas.map((medida) => JSON.stringify(medida))).size).toBe(1);
  }
});
