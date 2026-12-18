import { mkdirSync, rmSync } from 'node:fs';

import { chromium } from '@playwright/test';

import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './login';
import { connectApi } from './visual-api';
import { createModeSwitcher } from './visual-mode';
import {
  BASE_URL,
  ITEMS_FILE,
  ORIGINAL_MODE_FILE,
  SESSION_FILE,
  VISUAL_OUT_DIR,
  writeJson,
} from './visual-state';

/** Uma vez por execução: modo pendente restaurado, itens achados, sessão gravada, saída limpa. */
export default async function setup(): Promise<void> {
  rmSync(VISUAL_OUT_DIR, { recursive: true, force: true });
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });

  if (!hasAdminCredentials) throw new Error(MISSING_CREDENTIALS_REASON);
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ baseURL: BASE_URL });
    context.setDefaultNavigationTimeout(120_000);
    await context.request.get('/login').catch((cause: unknown) => {
      throw new Error(`A web em ${BASE_URL} não respondeu. Suba a API e a web antes.`, { cause });
    });
    await loginAsAdmin(await context.newPage());
    const api = await connectApi(context.request);
    await createModeSwitcher(api, ORIGINAL_MODE_FILE).restore();
    writeJson(ITEMS_FILE, await api.findItems());
    await context.storageState({ path: SESSION_FILE });
  } finally {
    await browser.close();
  }
}
