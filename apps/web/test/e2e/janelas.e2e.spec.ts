import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';

/**
 * Janela base (`components/ui/dialog.tsx`) com clique, teclado e histórico reais: o jsdom não
 * tem camada superior, fundo inerte nem layout. Usa a exclusão de Documento (com dados a perder)
 * e a confirmação de remover Arquivo. Vale em RED e GED e não altera nada: os envios são
 * interceptados. Precisa de um Documento sem exclusão pendente e de um Arquivo.
 */

test.describe.configure({ mode: 'serial' });

let page: Page;
let origem: Locator;
let janela: Locator;
let motivo: Locator;
let aviso: Locator;

const cancelar = () => janela.getByRole('button', { name: 'Cancelar' });
const fechar = () => janela.getByRole('button', { name: 'Fechar' });
const tocarFora = () => page.mouse.click(10, 10);

const FORMAS_DE_FECHAR: readonly (readonly [string, () => Promise<void>])[] = [
  ['X', () => fechar().click()],
  ['Esc', () => page.keyboard.press('Escape')],
  ['toque fora', tocarFora],
  ['Cancelar', () => cancelar().click()],
];

async function abrir(): Promise<void> {
  await origem.click();
  await page.getByRole('menuitem', { name: /^(Pedir exclusão|Excluir)$/ }).click();
  await expect(janela).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(120_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  // O axe exige um contexto próprio.
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  page = await context.newPage();
  await loginAsAdmin(page);

  await page.goto('/documents?view=documentos');
  // Com um pedido de exclusão pendente, o Detalhe não oferece outro.
  const linha = page.locator('tbody').getByRole('row').filter({ hasNotText: 'Exclusão pendente' }).first();
  await linha.getByRole('link').first().click();
  await page.waitForURL(/\/documents\/[0-9a-f-]{36}$/, { timeout: 60_000 });

  // Excluir fica no menu do Detalhe: é ao botão dele que o foco volta.
  origem = page.getByRole('group', { name: 'Ações do documento' }).locator('[aria-haspopup="menu"]');
  janela = page.getByRole('dialog', { name: /^(Pedir exclusão do|Excluir) documento\?$/ });
  motivo = janela.getByLabel('Motivo da exclusão');
  aviso = page.getByRole('dialog', { name: 'Descartar alterações?' });
});

test.afterAll(async () => {
  await page?.context().close();
});

test('é modal: a página atrás fica inerte, sem foco nem clique', async () => {
  await abrir();
  expect(await janela.evaluate((el) => el.matches(':modal'))).toBe(true);
  await origem.evaluate((el: HTMLElement) => el.focus());
  await expect(origem).not.toBeFocused();
  await expect(origem.click({ timeout: 1_000 })).rejects.toThrow(/intercepts pointer events/);
  await page.keyboard.press('Escape');
  await expect(janela).toBeHidden();
});

test('o foco entra, dá a volta dentro da janela e volta ao botão de origem', async () => {
  await abrir();
  await expect(motivo).toBeFocused();

  for (const tecla of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press(tecla);
      expect(await janela.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
  }

  await page.keyboard.press('Escape');
  await expect(janela).toBeHidden();
  await expect(origem).toBeFocused();
});

for (const [nome, acao] of FORMAS_DE_FECHAR) {
  test(`fecha por ${nome} e, com dados alterados, pergunta antes`, async () => {
    await abrir();
    await acao();
    await expect(janela).toBeHidden();

    await abrir();
    await motivo.fill('Duplicado');
    await acao();
    await expect(aviso).toBeVisible();
    await aviso.getByRole('button', { name: 'Continuar editando' }).click();
    await expect(aviso).toBeHidden();
    await expect(motivo).toHaveValue('Duplicado');

    await acao();
    await aviso.getByRole('button', { name: 'Descartar' }).click();
    await expect(janela).toBeHidden();
    await expect(origem).toBeFocused();
  });
}

test('Esc e toque fora fecham só a camada de cima', async () => {
  await abrir();
  await motivo.fill('Duplicado');
  for (const acao of [() => page.keyboard.press('Escape'), tocarFora]) {
    await page.keyboard.press('Escape');
    await expect(aviso).toBeVisible();
    await acao();
    await expect(aviso).toBeHidden();
    await expect(janela).toBeVisible();
  }
  await motivo.fill('');
  await page.keyboard.press('Escape');
  await expect(janela).toBeHidden();
});

test('selecionar texto e soltar o botão do mouse fora não fecha', async () => {
  await abrir();
  const campo = await motivo.boundingBox();
  if (!campo) throw new Error('O campo de motivo não está na tela.');
  await page.mouse.move(campo.x + campo.width / 2, campo.y + campo.height / 2);
  await page.mouse.down();
  await page.mouse.move(10, 10, { steps: 5 });
  await page.mouse.up();
  await expect(janela).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(janela).toBeHidden();
});

test('o voltar do navegador pergunta antes de perder os dados', async () => {
  const endereco = page.url();
  await abrir();
  await motivo.fill('Duplicado');
  await page.evaluate(() => window.history.back());

  await expect(aviso).toBeVisible();
  expect(page.url()).toBe(endereco);
  await aviso.getByRole('button', { name: 'Descartar' }).click();
  await expect(janela).toBeHidden();
});

test('nada fecha durante o envio; se falhar, a janela fica com os dados e o erro à vista', async () => {
  let liberar = (): void => undefined;
  const liberado = new Promise<void>((resolve) => {
    liberar = resolve;
  });
  const rota = /\/documents\/[0-9a-f-]{36}(\/pedido-exclusao)?$/;
  await page.route(rota, async (route) => {
    if (!['POST', 'DELETE'].includes(route.request().method())) return route.fallback();
    await liberado;
    return route.fulfill({
      status: 500,
      headers: { 'access-control-allow-origin': '*' },
      json: { success: false, error: { code: 'X', message: 'Falha simulada', statusCode: 500 } },
    });
  });

  const endereco = page.url();
  await abrir();
  await motivo.fill('Duplicado');
  await janela.locator('button[type="submit"]').click();
  await expect(janela).toHaveAttribute('aria-busy', 'true');

  await expect(fechar()).toBeDisabled();
  await expect(cancelar()).toBeDisabled();
  // Repetido de propósito: o navegador força o fechamento nativo no segundo Esc seguido.
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('Escape');
  await tocarFora();
  await page.evaluate(() => window.history.back());
  await expect(janela).toBeVisible();
  await expect(aviso).toBeHidden();
  expect(page.url()).toBe(endereco);

  liberar();
  const erro = page.locator('[data-sonner-toast]').filter({ hasText: 'Falha simulada' });
  await erro.click(); // falha se a janela cobrir o aviso
  await expect(janela).toBeVisible();
  await expect(motivo).toHaveValue('Duplicado');

  await page.unroute(rota);
  await page.keyboard.press('Escape');
  await aviso.getByRole('button', { name: 'Descartar' }).click();
});

test('no celular ocupa a tela inteira e o rodapé fica acima do teclado virtual', async () => {
  await abrir();
  const enviar = janela.locator('button[type="submit"]');
  try {
    await page.setViewportSize({ width: 767, height: 900 });
    // poll: espera a animação de entrada terminar
    const caixaDaJanela = () => janela.locator('form').boundingBox();
    await expect.poll(caixaDaJanela).toEqual({ x: 0, y: 0, width: 767, height: 900 });
    await page.setViewportSize({ width: 375, height: 667 });
    await expect.poll(caixaDaJanela).toEqual({ x: 0, y: 0, width: 375, height: 667 });

    // O teclado virtual encolhe só o visualViewport; o layout da página não muda.
    await page.evaluate(() => {
      const view = window.visualViewport;
      if (!view) throw new Error('Sem visualViewport.');
      Object.defineProperty(view, 'height', { value: 320, configurable: true });
      view.dispatchEvent(new Event('resize'));
    });
    for (const botao of [cancelar(), enviar]) {
      const caixa = await botao.boundingBox();
      expect(caixa?.height).toBeGreaterThanOrEqual(44);
      expect((caixa?.y ?? Infinity) + (caixa?.height ?? 0)).toBeLessThanOrEqual(320);
    }
  } finally {
    await page.evaluate(() => {
      if (window.visualViewport) Reflect.deleteProperty(window.visualViewport, 'height');
      window.visualViewport?.dispatchEvent(new Event('resize'));
    });
    await page.setViewportSize({ width: 1280, height: 800 });
  }
  await page.keyboard.press('Escape');
  await expect(janela).toBeHidden();
});

/** Menu de um Arquivo sem Dossiês: só ele pode ser removido. */
async function menuDeArquivoVazio(): Promise<Locator> {
  const linha = page
    .getByRole('table', { name: 'Arquivos' })
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: '0', exact: true }) });
  await expect(linha.first(), 'precisa de um Arquivo sem Dossiês').toBeVisible();
  return linha.first().getByRole('button', { name: /^Ações de / });
}

test('a confirmação começa no Cancelar, fecha de todas as formas e fica compacta no celular', async () => {
  await page.goto('/documents/arquivos');
  const menu = await menuDeArquivoVazio();
  const confirmacao = page.getByRole('dialog', { name: 'Remover arquivo?' });
  const acoes: readonly (() => Promise<void>)[] = [
    () => page.keyboard.press('Enter'), // o foco está no Cancelar
    () => page.keyboard.press('Escape'),
    tocarFora,
    () => confirmacao.getByRole('button', { name: 'Fechar' }).click(),
  ];
  for (const acao of acoes) {
    await menu.click();
    await page.getByRole('menuitem', { name: 'Remover' }).click();
    await expect(confirmacao.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await acao();
    await expect(confirmacao).toBeHidden();
    await expect(menu).toBeFocused();
  }

  await menu.click();
  await page.getByRole('menuitem', { name: 'Remover' }).click();
  await page.setViewportSize({ width: 375, height: 667 });
  const caixa = await confirmacao.locator('form').boundingBox();
  expect(caixa?.width).toBeLessThan(375);
  expect(caixa?.height).toBeLessThan(500);
});

test('a confirmação continua aberta quando o envio falha, e todo tipo de aviso é legível nos dois Temas', async () => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/documents/arquivos');
  const rota = /\/arquivos\/[0-9a-f-]{36}$/;
  await page.route(rota, (route) =>
    route.request().method() === 'DELETE'
      ? route.fulfill({
          status: 500,
          headers: { 'access-control-allow-origin': '*' },
          json: { success: false, error: { code: 'X', message: 'Falha simulada', statusCode: 500 } },
        })
      : route.fallback(),
  );
  await (await menuDeArquivoVazio()).click();
  await page.getByRole('menuitem', { name: 'Remover' }).click();
  const confirmacao = page.getByRole('dialog', { name: 'Remover arquivo?' });
  await confirmacao.getByRole('button', { name: 'Remover' }).click();

  const erro = page.locator('[data-sonner-toast]').filter({ hasText: 'Falha simulada' });
  await erro.hover(); // com o mouse em cima, o aviso não some durante a medição
  await expect(erro).toHaveCSS('opacity', '1');
  await expect(confirmacao).toBeVisible();

  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  const temaOriginal = await page.evaluate(() => document.documentElement.className);
  const fundos = new Set<string>();
  for (const tema of ['light', 'dark']) {
    // O sonner pinta pelo tipo e pelo Tema: trocá-los no aviso visível mede todos eles.
    for (const tipo of ['error', 'success', 'warning', 'info', 'normal']) {
      await erro.evaluate(
        (el, novo) => {
          document.documentElement.classList.remove('light', 'dark');
          document.documentElement.classList.add(novo.tema);
          el.closest('[data-sonner-toaster]')?.setAttribute('data-theme', novo.tema);
          el.setAttribute('data-type', novo.tipo);
        },
        { tema, tipo },
      );
      const axe = await new AxeBuilder({ page })
        .withRules(['color-contrast'])
        .include('[data-sonner-toast]')
        .analyze();
      expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.html)), `${tipo}, ${tema}`).toEqual([]);
      expect(axe.passes.length, `o axe mediu: ${tipo}, ${tema}`).toBeGreaterThan(0);
      fundos.add(await erro.evaluate((el) => getComputedStyle(el).backgroundColor));
    }
  }
  expect(fundos.size).toBe(2); // um por Tema: a troca teve efeito
  await page.evaluate((classe) => {
    document.documentElement.className = classe;
  }, temaOriginal);
  await page.unroute(rota);
  await page.keyboard.press('Escape');
  await expect(confirmacao).toBeHidden();
});

// Altura baixa no desktop: a página precisa rolar mesmo num departamento com poucos itens.
for (const viewport of [{ width: 375, height: 667 }, { width: 1440, height: 600 }]) {
  test(`fora de janela, o suspenso segue o campo e escolher não rola a página (${viewport.width} px)`, async () => {
    await page.setViewportSize(viewport);
    const suspenso = page.locator('[popover]');
    const casos = [
      ['/documents?view=documentos', 'svg.lucide-chevron-down', '[role="option"]'],
      ['/documents/upload', 'svg.lucide-calendar', 'button:text-is("Hoje")'],
    ] as const;
    for (const [rota, icone, opcao] of casos) {
      await page.goto(rota);
      await page.waitForLoadState('networkidle'); // opções carregadas: a mais longa define a largura
      const campo = page.locator(`main button:has(${icone})`).first();
      await campo.click();
      await expect(suspenso).toBeInViewport({ ratio: 1 });
      if (rota === '/documents/upload') {
        // O calendário tem largura própria: não estica com o campo. offsetWidth ignora a animação.
        expect(await suspenso.evaluate((el: HTMLElement) => el.offsetWidth)).toBe(288);
      }

      const pagina = page.locator('div.overflow-y-auto:has(main)'); // quem rola é a área do shell
      const rolagem = await pagina.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
        return el.scrollTop;
      });
      expect(rolagem).toBeGreaterThan(0);
      await suspenso.locator(opcao).first().click();
      await expect(suspenso).toHaveCount(0);
      await expect(campo).toBeFocused();
      expect(await pagina.evaluate((el) => el.scrollTop)).toBe(rolagem);
    }
  });
}
