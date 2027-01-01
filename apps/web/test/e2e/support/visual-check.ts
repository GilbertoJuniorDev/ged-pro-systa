import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import type { ModoUso } from '@ged/types';
import type { ThemeMode } from '@ged/utils';

import { connectApi } from './visual-api';
import { fullContentHeight, measureOverflow, waitForSettledLayout } from './visual-layout';
import type { VisualMatrix } from './visual-matrix';
import { createModeSwitcher, type ModeSwitcher } from './visual-mode';
import { contrastNodes, type CaptureResult, type SkippedScreen } from './visual-report';
import { captureFileName, resolvePath, summarizeViolations } from './visual-screens';
import type { ItemIds, VisualScreen } from './visual-screens';
import {
  BASE_URL,
  ITEMS_FILE,
  ORIGINAL_MODE_FILE,
  readJson,
  SESSION_FILE,
  VISUAL_OUT_DIR,
  writeJson,
} from './visual-state';

/**
 * Harness de verificação visual (ADR 0002 e 0004): cada tela, em cada Modo de uso, largura e
 * Tema, vira um print e duas medidas — contraste (axe) e rolagem lateral da página. Só falha
 * por elas com VISUAL_STRICT=1. Como rodar: `test/e2e/VISUAL.md`.
 */

const STRICT = process.env['VISUAL_STRICT'] === '1';

/** Chave do localStorage que o next-themes lê (default dele; o ThemeProvider não muda). */
const THEME_STORAGE_KEY = 'theme';
const NEXT_DEV_OVERLAY = 'nextjs-portal';

/** Alturas de aparelhos comuns; só importam para o que depende da altura da janela. */
const viewportHeight = (width: number): number => (width < 768 ? 812 : width < 1024 ? 1024 : 900);

/** Estado final de toda animação: medir cor no meio de um fade daria resultado aleatório. */
const STABLE_CSS = `
  ${NEXT_DEV_OVERLAY} { display: none !important; }
  *, *::before, *::after {
    transition: none !important;
    animation-duration: 0s !important;
    animation-delay: 0s !important;
    animation-iteration-count: 1 !important;
  }`;

const FLAT_CANVAS_CSS = '.bg-canvas { background-image: none !important; }';

const ITEM_NAMES = {
  documentoId: 'Documento',
  arquivoId: 'Arquivo',
  dossieId: 'Dossiê',
  usuarioId: 'Usuário',
  listagemId: 'Listagem de Eliminação',
} as const;

async function newContext(browser: Browser, storageState?: string): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL: BASE_URL, reducedMotion: 'reduce', storageState });
  context.setDefaultNavigationTimeout(120_000); // a 1ª visita compila a rota no `next dev`
  return context;
}

/** Recarrega a sessão como `useSession().update()` faz: é dela que a web lê o Modo de uso. */
export async function refreshSession(
  context: BrowserContext,
  mode: ModoUso,
  data: { readonly selectedDepartmentId?: string } = {},
): Promise<void> {
  const csrf = (await (await context.request.get('/api/auth/csrf')).json()) as { csrfToken: string };
  const response = await context.request.post('/api/auth/session', {
    data: { csrfToken: csrf.csrfToken, data },
  });
  if (!response.ok()) throw new Error(`A web respondeu ${response.status()} ao recarregar a sessão.`);
  const session = (await response.json()) as { user?: { modoUso?: ModoUso } } | null;
  if (session?.user?.modoUso !== mode) {
    throw new Error(`A sessão não passou para o modo ${mode} (veio ${session?.user?.modoUso}).`);
  }
}

/** Troca o Modo de uso da instância e a sessão deste contexto passa a mostrá-lo. */
export async function passarAoModo(
  context: BrowserContext,
  modo: ModeSwitcher | undefined,
  modoUso: ModoUso,
): Promise<void> {
  await modo?.ensure(modoUso);
  await refreshSession(context, modoUso);
}

async function openScreen(page: Page, screen: VisualScreen, route: string): Promise<void> {
  if (screen.path.startsWith('/sessao-expirada')) {
    // A contagem regressiva levaria ao login no meio da verificação.
    await page.addInitScript(() => {
      window.setInterval = (() => 0) as unknown as typeof window.setInterval;
    });
  }
  const response = await page.goto(route);
  const status = response?.status() ?? 0;
  expect(status, `${route} respondeu ${status}`).toBeLessThan(400);
  await page.waitForLoadState('networkidle');
  if (screen.requiresAuth) {
    expect(new URL(page.url()).pathname, 'a sessão caiu').not.toMatch(/^\/(login|sessao-expirada)/);
  }
  await page.addStyleTag({ content: STABLE_CSS });
}

/** Troca o Tema sem recarregar: o next-themes segue o evento `storage` de outra aba. */
async function applyTheme(page: Page, theme: ThemeMode): Promise<void> {
  // Repete até valer: logo depois de compilar, a página fica ociosa antes de ouvir o evento.
  await expect(async () => {
    await page.evaluate(
      ([key, value]) => {
        window.localStorage.setItem(key, value);
        window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }));
      },
      [THEME_STORAGE_KEY, theme] as const,
    );
    await expect(page.locator('html')).toHaveClass(new RegExp(`(^|\\s)${theme}(\\s|$)`), { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
}

/** Janela na largura pedida e alta o bastante para todo o conteúdo aparecer. */
async function fitViewport(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: viewportHeight(width) });
  await waitForSettledLayout(page);
  await page.setViewportSize({ width, height: await fullContentHeight(page) });
}

interface TransparencyEmulation {
  /** `true` = o usuário pediu menos transparência no sistema operacional. */
  readonly reduce: (value: boolean) => Promise<void>;
  readonly stop: () => Promise<void>;
}

/**
 * O axe não mede texto sobre degradê ou vidro. Para ele, o vidro vira sólido (transparência
 * reduzida) e o fundo da página perde o degradê; o contraste sobre os dois é provado em
 * `theme-brand.spec.ts`. O print sai com ambos, e é preciso pedir: sem emulação, vale a
 * configuração do computador que roda o harness.
 */
async function emulateTransparency(page: Page): Promise<TransparencyEmulation> {
  const cdp = await page.context().newCDPSession(page);
  return {
    reduce: async (value) => {
      await cdp.send('Emulation.setEmulatedMedia', {
        features: [
          { name: 'prefers-reduced-transparency', value: value ? 'reduce' : 'no-preference' },
          { name: 'prefers-reduced-motion', value: 'reduce' },
        ],
      });
      const applied = await page.evaluate(
        () => window.matchMedia('(prefers-reduced-transparency: reduce)').matches,
      );
      expect(applied, 'o navegador não emulou a preferência de transparência').toBe(value);
    },
    stop: () => cdp.detach(),
  };
}

async function capture(
  page: Page,
  target: Pick<CaptureResult, 'screen' | 'path' | 'mode' | 'width' | 'theme'>,
): Promise<CaptureResult> {
  const transparency = await emulateTransparency(page);
  await transparency.reduce(false);
  await waitForSettledLayout(page);
  const overflow = await measureOverflow(page);
  const file = path.join(VISUAL_OUT_DIR, captureFileName(target));
  await page.screenshot({ path: file, fullPage: true });
  await transparency.reduce(true);
  const flatCanvas = await page.addStyleTag({ content: FLAT_CANVAS_CSS });
  // Modo "legacy": sem iframes nas telas, dispensa a aba extra que o axe abre por análise.
  const axe = await new AxeBuilder({ page })
    .setLegacyMode(true)
    .withRules(['color-contrast'])
    .exclude(NEXT_DEV_OVERLAY)
    .analyze();
  await flatCanvas.evaluate((style) => style.parentNode?.removeChild(style));
  await transparency.stop();

  const result: CaptureResult = { ...target, violations: summarizeViolations(axe.violations), overflow };
  writeJson(file.replace(/\.png$/, '.json'), result);
  return result;
}

/** Um teste por tela e Modo de uso, cobrindo as larguras e os Temas pedidos. */
export function defineVisualSuite(screens: readonly VisualScreen[], matrix: VisualMatrix): void {
  for (const mode of matrix.modes) {
    test.describe(`Modo ${mode}`, () => {
      let signedIn: BrowserContext;
      let anonymous: BrowserContext;

      test.beforeAll(async ({ browser }) => {
        signedIn = await newContext(browser, SESSION_FILE);
        anonymous = await newContext(browser);
        const api = await connectApi(signedIn.request);
        await createModeSwitcher(api, ORIGINAL_MODE_FILE).ensure(mode);
        await refreshSession(signedIn, mode);
      });

      test.afterAll(async () => {
        // O refresh token pode ter girado: o próximo worker precisa do cookie atual.
        await signedIn?.storageState({ path: SESSION_FILE });
        await signedIn?.close();
        await anonymous?.close();
      });

      for (const screen of screens) {
        test(`${screen.name} (${screen.path})`, async () => {
          const { path: route, missing } = resolvePath(screen.path, readJson<ItemIds>(ITEMS_FILE));
          if (missing.length > 0) {
            const names = missing.map((item) => ITEM_NAMES[item]).join(' nem ');
            const reason = `Nenhum ${names} no banco local; crie um para verificar esta tela.`;
            const skipped: SkippedScreen = { screen: screen.name, mode, reason };
            writeJson(path.join(VISUAL_OUT_DIR, `${screen.name}--${mode.toLowerCase()}.skip.json`), skipped);
            if (STRICT) throw new Error(reason);
            test.skip(true, reason);
          }

          const page = await (screen.requiresAuth ? signedIn : anonymous).newPage();
          try {
            await openScreen(page, screen, route);
            for (const width of matrix.widths) {
              await fitViewport(page, width);
              for (const theme of matrix.themes) {
                await applyTheme(page, theme);
                const result = await capture(page, {
                  screen: screen.name,
                  path: screen.path,
                  mode,
                  width,
                  theme,
                });
                if (STRICT) {
                  const where = `${screen.name} (${mode}, ${width}px, ${theme})`;
                  expect.soft(contrastNodes(result), `contraste em ${where}`).toBe(0);
                  expect.soft(result.overflow, `rolagem lateral em ${where}`).toBeNull();
                }
              }
            }
          } finally {
            await page.close();
          }
        });
      }
    });
  }
}
