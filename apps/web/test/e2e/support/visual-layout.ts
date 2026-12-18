import { expect, type Locator, type Page } from '@playwright/test';

import type { OverflowSummary } from './visual-report';

/**
 * O que o harness lê do layout. "Página" aqui é o documento mais os ancestrais de `<main>`
 * que rolam: no shell autenticado quem rola é um contêiner interno, e olhar só o documento
 * nunca acusaria nada. Tabela com rolagem própria, dentro de `<main>`, não conta.
 */

/** scrollWidth e clientWidth são arredondados: 1px de diferença pode não ser rolagem. */
const ROUNDING_PX = 1;
const MAX_CULPRITS = 5;

const LOADING_TIMEOUT_MS = 20_000;

/** Skeletons são blocos sem texto; o que pulsa com texto, ícone ou cor de status é enfeite. */
function loadingIndicators(page: Page): Locator {
  const skeletons = page.locator('.animate-pulse:not(svg):not(.bg-success)').filter({ hasNotText: /\S/ });
  return skeletons.or(page.locator('.animate-spin')).filter({ visible: true });
}

/** Marca os contêineres da página com `data-visual-scroller`, para as leituras seguintes. */
function markScrollers(page: Page): Promise<void> {
  return page.evaluate(() => {
    document.scrollingElement?.setAttribute('data-visual-scroller', '');
    for (const main of document.querySelectorAll('main')) {
      for (let el: Element | null = main; el && el !== document.documentElement; el = el.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(el).overflowX)) el.setAttribute('data-visual-scroller', '');
      }
    }
  });
}

/** Espera a tela parar: sem carregamento à vista e layout igual por alguns quadros. */
export async function waitForSettledLayout(page: Page): Promise<void> {
  await expect(loadingIndicators(page), 'a tela ainda está carregando').toHaveCount(0, {
    timeout: LOADING_TIMEOUT_MS,
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    const signature = (): string =>
      [...document.querySelectorAll('body *')]
        .map((el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return `${x},${y},${width},${height}`;
        })
        .join(';');
    const deadline = performance.now() + 5_000;
    let previous = '';
    for (let equal = 0; equal < 3 && performance.now() < deadline; ) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const current = signature();
      equal = current === previous ? equal + 1 : 0;
      previous = current;
    }
  });
}

export async function measureOverflow(page: Page): Promise<OverflowSummary | null> {
  await markScrollers(page);
  return page.evaluate(
    ([rounding, maxCulprits]) => {
      const describe = (el: Element): string =>
        [el.tagName.toLowerCase(), ...[...el.classList].slice(0, 3)].join('.');
      const worst = [...document.querySelectorAll('[data-visual-scroller]')]
        .map((el) => ({ el, px: el.scrollWidth - el.clientWidth }))
        .sort((a, b) => b.px - a.px)[0];
      if (!worst || worst.px <= rounding) return null;

      const limit = worst.el.getBoundingClientRect().left + worst.el.clientWidth + rounding;
      const past = (el: Element): boolean => el.getBoundingClientRect().right > limit;
      // Dentro de um contêiner que já recorta ou rola, o excesso não chega à página.
      const contained = (el: Element): boolean => {
        for (let up = el.parentElement; up && up !== worst.el; up = up.parentElement) {
          if (getComputedStyle(up).overflowX !== 'visible') return true;
        }
        return false;
      };
      const culprits = [...worst.el.querySelectorAll('*')]
        .filter((el) => past(el) && !contained(el) && ![...el.children].some(past))
        .slice(0, maxCulprits)
        .map(describe);
      return { px: worst.px, container: describe(worst.el), culprits };
    },
    [ROUNDING_PX, MAX_CULPRITS] as const,
  );
}

/** Altura de janela em que o contêiner interno mostra tudo, para o print e o axe verem. */
export async function fullContentHeight(page: Page): Promise<number> {
  await markScrollers(page);
  return page.evaluate(() => {
    const hidden = [...document.querySelectorAll('[data-visual-scroller]')]
      .filter((el) => el !== document.scrollingElement)
      .map((el) => el.scrollHeight - el.clientHeight);
    return window.innerHeight + Math.max(0, ...hidden);
  });
}
