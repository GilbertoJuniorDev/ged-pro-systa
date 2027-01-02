import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';

/**
 * O sistema só com o teclado, com teclas reais: em cada tela, toda parada do Tab tem nome, foco
 * visível e nada por cima; e um percurso inteiro, do menu ao formulário, sem o mouse. O detalhe de
 * cada peça está nos testes dela (barra lateral, Tarja, janelas, tabelas, árvore do Plano, login).
 * Nada é gravado. Precisa do modo GED e de E2E_DEPARTMENT com Documentos e Dossiês. Faz 1 login.
 */

const TELAS = [
  '/', '/documents?view=arquivos', '/documents?view=dossies', '/documents?view=documentos', '/documents?view=avulsos',
  '/documents/arquivos', '/documents/upload', '/documents/classificar-documentos', '/documents/transferencias',
  '/documents/avaliacao', '/documents/recolhimento', '/documents/eliminacao',
  '/documents/exclusoes-pendentes', '/documents/lixeira', '/documents/classificacao', '/documents/temporalidade',
  '/configuracoes', '/admin/tipos-documentais', '/admin/enderecamento', '/admin/departamentos', '/admin/users',
  '/admin/users/new', '/admin/aparencia', '/admin/empresa', '/admin/empresa?aba=modo-uso', '/admin/empresa?aba=comissao', '/admin/audit-logs',
  '/admin/perfis', '/admin/assinatura', '/admin/logs', '/sobre', '/portal',
] as const;
const LIMITE = 150;
const MARCA_DE_ERRO = '[erro da página]';

let context: BrowserContext;
let page: Page;
/** O que o navegador acusou de erro: cada um viraria um registro em Logs de erro. */
const erros: string[] = [];

/** O que está errado na parada atual do Tab; `null` quando a volta terminou. */
function defeitos(): Promise<readonly string[] | null> {
  return page.evaluate(async () => {
    const alvo = document.activeElement;
    if (!(alvo instanceof HTMLElement) || alvo === document.body || alvo.dataset['visitado']) return null;
    alvo.dataset['visitado'] = 'sim';
    // Direto ao estado final: esperar cada transição custava 150 ms por parada. As que não têm fim seguem.
    for (const animacao of document.getAnimations()) {
      if (animacao.effect?.getComputedTiming().endTime !== Infinity) animacao.finish();
    }

    // O anel pode estar no próprio elemento ou na caixa que ele cobre (campo de arquivo, caixa de seleção).
    const temAnel = (el: Element | null | undefined): boolean => {
      if (!el) return false;
      // No `::after` quando o alvo é o cartão inteiro.
      return [getComputedStyle(el), getComputedStyle(el, '::after')].some(({ outlineStyle, outlineWidth, boxShadow }) => {
        const sombras = boxShadow.split(/,(?![^(]*\))/).filter((s) => !/rgba\(0, 0, 0, 0\)|\/ 0\)/.test(s));
        return (outlineStyle !== 'none' && parseFloat(outlineWidth) > 0) || sombras.some((s) => /0px 0px 0px [1-9]/.test(s));
      });
    };
    const rotulos = alvo instanceof HTMLInputElement || alvo instanceof HTMLTextAreaElement || alvo instanceof HTMLButtonElement ? [...(alvo.labels ?? [])] : [];
    const nome = [
      alvo.getAttribute('aria-label'),
      ...(alvo.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => document.getElementById(id)?.innerText),
      ...rotulos.map((rotulo) => rotulo.innerText),
      alvo.innerText,
    ].find((texto) => texto?.trim());
    // O meio da parte à vista: num campo de várias linhas, o navegador só rola até a linha do cursor.
    const { left, right, top, bottom } = alvo.getBoundingClientRect();
    const porCima = document.elementFromPoint(
      (Math.max(left, 0) + Math.min(right, innerWidth)) / 2,
      (Math.max(top, 0) + Math.min(bottom, innerHeight)) / 2,
    );
    // Uma região que só rola recebe foco do navegador para as setas a rolarem: não é um controle.
    const soRola = alvo.tabIndex < 0 && !alvo.matches('a, button, input, textarea, select');
    const problemas = [
      !nome && !soRola && 'sem nome',
      ![alvo, alvo.parentElement, alvo.nextElementSibling].some(temAnel) && 'sem foco visível',
      !(porCima && (alvo.contains(porCima) || porCima.contains(alvo))) && `${porCima ? `coberto por <${porCima.tagName.toLowerCase()} class="${porCima.className.toString().slice(0, 60)}">` : 'fora da tela'}`,
    ].filter((problema) => problema !== false);
    return problemas.map((problema) => `${problema}: <${alvo.tagName.toLowerCase()}> ${nome ?? alvo.outerHTML.slice(0, 80)}`);
  });
}

const focado = () => page.locator(':focus');
/** Aperta a tecla até o foco chegar ao alvo. */
async function ate(nome: string | RegExp, papel: 'link' | 'button' | 'textbox' | 'checkbox', tecla = 'Tab'): Promise<void> {
  const alvo = page.getByRole(papel, { name: nome }).and(focado());
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press(tecla);
    if ((await alvo.count()) > 0) return;
  }
  throw new Error(`O foco não chegou a "${String(nome)}" com ${tecla}`);
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000);
  context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  context.setDefaultNavigationTimeout(120_000);
  page = await context.newPage();
  page.on('console', (mensagem) => {
    if (mensagem.text().startsWith(MARCA_DE_ERRO)) erros.push(mensagem.text());
  });
  await page.addInitScript((marca) => {
    window.addEventListener('error', (evento) => console.info(marca, evento.message));
  }, MARCA_DE_ERRO);
  await loginAsAdmin(page);
});

test.afterAll(async () => {
  await context?.close();
});

for (const width of [375, 1440]) {
  test(`toda parada do Tab tem nome, foco visível e nada por cima (${width} px)`, async () => {
    test.setTimeout(480_000);
    await page.setViewportSize({ width, height: 900 });
    const achados: Record<string, readonly string[]> = {};
    for (const tela of TELAS) {
      await page.goto(tela);
      await page.waitForLoadState('networkidle');
      // A ferramenta do servidor de desenvolvimento flutua sobre o canto da tela.
      await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
      const problemas: string[] = [];
      let paradas = 0;
      for (; paradas < LIMITE; paradas += 1) {
        await page.keyboard.press('Tab');
        const daParada = await defeitos();
        if (daParada === null) break;
        problemas.push(...daParada);
      }
      expect(paradas, tela).toBeGreaterThanOrEqual(2); // menu e departamento: uma lista vazia pode não ter mais nada, nem rolagem
      if (problemas.length > 0) achados[tela] = problemas;
    }
    expect(achados).toEqual({});
  });
}

test('do menu ao formulário só com o teclado: menu, Tarja, lista, janela, seleção, data e descarte', async () => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  erros.length = 0;
  await page.goto('/');
  await ate('Acervo', 'link');
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/documents$/);
  await page.goto('/documents?view=documentos');
  await expect(page.getByRole('table')).toHaveAttribute('aria-busy', 'false');

  // Tarja: abre, percorre e fecha sem trocar.
  await ate(/Trocar departamento/, 'button');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('list', { name: /epartamento/ }).locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /Trocar departamento/ })).toBeFocused();

  // Filtro: escolher com as setas muda o endereço, e o foco volta ao campo.
  await ate('Nível de acesso', 'button');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Buscar…' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/conf=/);
  await expect(page.getByRole('button', { name: 'Nível de acesso' })).toBeFocused();

  // Linha: o menu abre com o foco dentro, anda com as setas e devolve o foco.
  await page.goto('/documents?view=dossies');
  await ate(/^Ações de /, 'button');
  const gatilho = await focado().getAttribute('aria-label');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu').getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('menu').getByRole('menuitem').last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: gatilho ?? '', exact: true })).toBeFocused();

  // Formulário em janela: o foco entra, a seleção funciona, e o Esc pergunta antes de descartar.
  await ate('Novo Dossiê', 'button', 'Shift+Tab');
  await page.keyboard.press('Enter');
  const janela = page.getByRole('dialog', { name: /Novo Dossiê/ });
  await expect(janela.locator(':focus')).toHaveCount(1);
  await page.keyboard.type('Dossiê pelo teclado');
  await ate('Classe', 'button');
  await page.keyboard.press('Enter');
  await expect(janela.getByRole('textbox', { name: 'Buscar…' })).toBeFocused();
  await page.keyboard.type('010.1');
  await page.keyboard.press('Enter');
  await expect(janela.getByRole('button', { name: 'Classe' })).toHaveAccessibleDescription(/^010\.1/);
  await page.keyboard.press('Escape');
  const pergunta = page.getByRole('dialog', { name: /Descartar/ });
  await expect(pergunta).toBeVisible();
  await ate(/^Descartar/, 'button');
  await page.keyboard.press('Enter');
  await expect(janela).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Novo Dossiê' })).toBeFocused();

  // Data: abre, escolhe um dia e volta ao campo.
  await page.goto('/documents/upload');
  await ate(/^Data do documento/, 'button');
  await page.keyboard.press('Enter');
  await ate('Hoje', 'button');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^Data do documento/ })).toBeFocused();
  await expect(page.getByRole('button', { name: /^Data do documento/ })).toHaveAccessibleDescription(/^\d{2}\/\d{2}\/\d{4}$/);
  expect(erros).toEqual([]);
});
