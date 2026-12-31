import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

import { VISUAL_OUT_DIR } from './visual-state';

const LARGURAS = [375, 768, 1024, 1440] as const;

/** Contraste e largura de um trecho aberto, nas quatro larguras e nos dois Temas, com os prints, rolados até `foco`. */
export async function medir(page: Page, seletor: string, nome: string, foco?: Locator): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await page.addStyleTag({
    content: `nextjs-portal, [data-sonner-toaster] { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  const antes = page.viewportSize();
  for (const width of LARGURAS) {
    await page.setViewportSize({ width, height: width < 768 ? 667 : 800 });
    for (const tema of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, tema);
      const caso = `${nome}--${width}--${tema}`;
      await foco?.scrollIntoViewIfNeeded();
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sobra, caso).toBeLessThanOrEqual(0);
      const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).include(seletor).analyze();
      expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `${caso}.png`) });
    }
  }
  if (antes) await page.setViewportSize(antes);
}
