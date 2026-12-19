import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';

/**
 * Barra lateral nas três larguras, com clique, toque fora e teclado reais: o jsdom não calcula
 * layout, e foi assim que o menu preso aberto no celular passou pelos testes de componente.
 * Entra como Super Admin e não altera nada no servidor.
 */

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

const navegacao = () => page.getByRole('navigation', { name: 'Principal' });
const gaveta = () => page.getByRole('dialog', { name: 'Menu' });
const abrirMenu = () => page.getByRole('button', { name: 'Abrir menu' });
const menuDoUsuario = () => page.getByRole('menu');
const barra = () => page.getByRole('complementary').first();
const botaoDoUsuario = () => barra().locator('[aria-haspopup="menu"]:visible');

async function irPara(width: number, path = '/sobre'): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(path);
  await expect(page.getByRole('main')).toBeVisible();
}

/** Mede os alvos visíveis de uma área e devolve os menores que 44 px. */
function alvosPequenos(area: Locator): Promise<string[]> {
  return area.evaluate((root) =>
    [...root.querySelectorAll<HTMLElement>('a, button')]
      .filter((el) => el.getClientRects().length > 0)
      .filter((el) => Math.min(el.offsetWidth, el.offsetHeight) < 44)
      .map((el) => `${el.textContent || el.ariaLabel}: ${el.offsetWidth}x${el.offsetHeight}`),
  );
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(120_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext();
  page = await context.newPage();
  await loginAsAdmin(page);
  await page.goto('/sobre');
});

test.afterAll(async () => {
  await context?.close();
});

test.describe('gaveta, abaixo de 1024 px', () => {
  for (const width of [375, 768, 1023]) {
    test(`a ${width} px começa fechada e o conteúdo usa a largura toda`, async () => {
      await irPara(width);
      await expect(navegacao()).toBeHidden();
      const main = await page.getByRole('main').boundingBox();
      expect(main?.x).toBe(0);
      expect(main?.width).toBe(width);

      await abrirMenu().click();
      await expect(gaveta()).toBeVisible();
      await expect(gaveta().getByRole('button', { name: 'Fechar menu' })).toBeFocused();
    });
  }

  const formas: readonly (readonly [string, () => Promise<void>])[] = [
    ['X', () => gaveta().getByRole('button', { name: 'Fechar menu' }).click()],
    ['Esc', () => page.keyboard.press('Escape')],
    ['toque fora', () => page.mouse.click(360, 400)],
  ];
  for (const [nome, fechar] of formas) {
    test(`fecha por ${nome} e devolve o foco ao botão`, async () => {
      await irPara(375);
      await abrirMenu().click();
      await expect(gaveta()).toBeVisible();
      await fechar();
      await expect(gaveta()).toBeHidden();
      await expect(abrirMenu()).toBeFocused();
    });
  }

  test('fecha ao escolher um item, e no voltar do navegador', async () => {
    await irPara(375);
    await abrirMenu().click();
    await gaveta().getByRole('link', { name: 'Configurações' }).click();
    await expect(gaveta()).toBeHidden();
    await page.waitForURL('**/configuracoes');

    await abrirMenu().click();
    await page.goBack();
    await page.waitForURL('**/sobre');
    await expect(gaveta()).toBeHidden();
  });

  test('o Tab não sai da gaveta e os alvos têm 44 px', async () => {
    await irPara(375); // em /sobre, Configurações já vem aberta
    await abrirMenu().click();
    expect(await alvosPequenos(gaveta())).toEqual([]);

    for (const tecla of ['Tab', 'Shift+Tab']) {
      for (let i = 0; i < 30; i += 1) {
        await page.keyboard.press(tecla);
        expect(await gaveta().evaluate((el) => el.contains(document.activeElement))).toBe(true);
      }
    }
  });

  test('dentro da gaveta, Esc e toque fora fecham primeiro o menu do usuário', async () => {
    await irPara(375);
    await abrirMenu().click();
    const botao = gaveta().locator('[aria-haspopup="menu"]');

    await botao.click();
    await expect(menuDoUsuario()).toBeVisible();
    expect(await alvosPequenos(menuDoUsuario())).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(menuDoUsuario()).toBeHidden();
    await expect(botao).toBeFocused();
    await expect(gaveta()).toBeVisible();

    await botao.click();
    await page.mouse.click(360, 400);
    await expect(menuDoUsuario()).toBeHidden();
    await expect(gaveta()).toBeVisible();
    await page.mouse.click(360, 400);
    await expect(gaveta()).toBeHidden();
  });

  test('some quando a tela cresce e a barra fixa aparece', async () => {
    await irPara(768);
    await abrirMenu().click();
    await expect(gaveta()).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(gaveta()).toBeHidden();
    await expect(navegacao()).toBeVisible();
  });
});

test.describe('ícones, de 1024 a 1279 px', () => {
  test('mostra a dica no mouse e no foco por teclado, e Esc a dispensa', async () => {
    await irPara(1024);
    const grupo = navegacao().getByRole('button', { name: 'Configurações' });
    const dica = page.locator('[popover]', { hasText: 'Configurações' });

    await grupo.hover();
    await expect(dica).toBeVisible();
    const caixa = await dica.boundingBox();
    expect(caixa?.x).toBeGreaterThanOrEqual(44);
    // Passar do ícone para a dica não a fecha.
    await page.mouse.move((caixa?.x ?? 0) + 30, (caixa?.y ?? 0) + 22, { steps: 8 });
    await expect(dica).toBeVisible();
    await page.mouse.move(800, 400);
    await expect(dica).toBeHidden();

    await page.keyboard.press('Tab');
    await expect(grupo).toBeFocused();
    await expect(dica).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dica).toBeHidden();
    await expect(grupo).toBeFocused();
  });

  test('abre os itens do grupo ao lado, por mouse e por teclado', async () => {
    await irPara(1024);
    const grupo = navegacao().getByRole('button', { name: 'Configurações' });
    const itens = page.getByRole('list', { name: 'Configurações' });

    await grupo.click();
    await expect(itens).toBeVisible();
    expect(await alvosPequenos(itens)).toEqual([]);
    // O último item é alcançável mesmo com a tela baixa: a lista rola por dentro.
    await page.setViewportSize({ width: 1024, height: 480 });
    const ultimo = itens.getByRole('link', { name: 'Logs de erro' });
    await ultimo.scrollIntoViewIfNeeded();
    await expect(ultimo).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.mouse.click(800, 400);
    await expect(itens).toBeHidden();

    await grupo.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(itens.getByRole('link').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(itens).toBeHidden();
    await expect(grupo).toBeFocused();

    await grupo.click();
    await itens.getByRole('link', { name: 'Usuários' }).click();
    await page.waitForURL('**/admin/users');
    await expect(itens).toBeHidden();
  });

  test('o menu do usuário abre inteiro na tela, com a assinatura e a troca de departamento', async () => {
    await irPara(1279);
    expect(await alvosPequenos(barra())).toEqual([]);
    await botaoDoUsuario().click();
    for (const nome of [/^Ativar tema/, 'Minha assinatura', 'Trocar Departamento', 'Sair']) {
      await expect(menuDoUsuario().getByRole('menuitem', { name: nome })).toBeInViewport({ ratio: 1 });
    }
    await page.keyboard.press('ArrowDown');
    await expect(menuDoUsuario().getByRole('menuitem', { name: 'Minha assinatura' })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/configuracoes/assinatura');
  });
});

test('a partir de 1280 px é completa, e o Tema troca pelo menu do usuário', async () => {
  await irPara(1280);
  await expect(navegacao().getByRole('link', { name: 'Configurações' })).toHaveText('Configurações');
  const fundo = () => barra().evaluate((el) => getComputedStyle(el).backgroundColor);
  const fundoClaro = await fundo();

  await expect(page.locator('html')).toHaveClass(/light/);
  await botaoDoUsuario().click();
  await menuDoUsuario().getByRole('menuitem', { name: 'Ativar tema escuro' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  // Escura nos dois Temas: o fundo não muda.
  expect(await fundo()).toBe(fundoClaro);

  await botaoDoUsuario().click();
  await menuDoUsuario().getByRole('menuitem', { name: 'Ativar tema claro' }).click();
  await expect(page.locator('html')).toHaveClass(/light/);
});

test('o Portal abre em nova aba e esta tela fica onde está', async () => {
  for (const width of [375, 1024, 1280]) {
    await irPara(width);
    if (width === 375) await abrirMenu().click();
    const area = width === 375 ? gaveta() : navegacao();
    const [portal] = await Promise.all([
      context.waitForEvent('page'),
      area.getByRole('link', { name: 'Portal (abre em nova aba)' }).click(),
    ]);
    await portal.waitForURL('**/portal');
    await portal.close();
    await expect(page).toHaveURL(/\/sobre$/);
    await expect(gaveta()).toBeHidden();
  }
});

test('a página de Configurações tem os mesmos itens do menu, e cada um abre a sua tela', async () => {
  test.setTimeout(180_000); // a primeira visita a cada tela compila no servidor de desenvolvimento
  await irPara(1280, '/configuracoes');
  const cartoes = page.getByRole('list', { name: 'Itens de Configurações' }).getByRole('link');
  const nomes = await cartoes.getByRole('heading').allTextContents();
  const destinos = await cartoes.evaluateAll((links) => links.map((a) => a.getAttribute('href')));
  const grupo = navegacao().locator('div', { has: page.getByRole('link', { name: 'Configurações' }) }).last();
  const doMenu = grupo.locator('xpath=following-sibling::div').getByRole('link');
  expect(await doMenu.allTextContents()).toEqual(nomes);
  expect(nomes.length).toBeGreaterThan(10);

  for (const [i, destino] of destinos.entries()) {
    await page.goto('/configuracoes');
    await cartoes.nth(i).click();
    await page.waitForURL(`**${destino}`);
    await expect(navegacao().locator('[aria-current="page"]')).toHaveText(nomes[i] ?? '');
  }
});

test('endereços antigos levam aos novos', async () => {
  for (const [antigo, novo, titulo] of [
    ['/admin/settings', '/configuracoes', 'Configurações'],
    ['/admin/plano-classificacao', '/documents/classificacao', 'Plano de Classificação'],
  ] as const) {
    const resposta = await context.request.get(antigo, { maxRedirects: 0 });
    expect(resposta.status()).toBe(307);
    await page.goto(antigo);
    await expect(page).toHaveURL(new RegExp(`${novo}$`));
    await expect(page.getByRole('main').getByRole('heading', { name: titulo }).first()).toBeVisible();
  }
});

test('o HTML do servidor já tem a forma certa em cada largura, sem JavaScript', async ({ browser }) => {
  const semJs = await browser.newContext({
    javaScriptEnabled: false,
    storageState: await context.storageState(),
  });
  const pagina = await semJs.newPage();
  for (const [width, coluna] of [[1023, 0], [1024, 72], [1279, 72], [1280, 256]] as const) {
    await pagina.setViewportSize({ width, height: 800 });
    await pagina.goto('/sobre');
    const main = await pagina.getByRole('main').boundingBox();
    expect(main?.x, `${width} px`).toBe(coluna);
    expect(main?.width, `${width} px`).toBe(width - coluna);
  }
  await semJs.close();
});

// Por último: limpa a seleção da sessão.
test('no celular, a troca de departamento leva à seleção', async () => {
  await irPara(375);
  await abrirMenu().click();
  await gaveta().locator('[aria-haspopup="menu"]').click();
  await menuDoUsuario().getByRole('menuitem', { name: 'Trocar Departamento' }).click();
  await page.waitForURL('**/selecionar-departamento');
  await expect(page.getByRole('button', { name: /visualização admin/i })).toBeVisible();
});
