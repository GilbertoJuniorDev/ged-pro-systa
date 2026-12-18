import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/**
 * Verificação visual (`pnpm test:visual`, ver `test/e2e/VISUAL.md`). Config própria porque o
 * setup/teardown faz login, descobre itens e restaura o Modo de uso — o que os outros e2e não
 * precisam. Um worker só: o Modo de uso é da instância inteira.
 */
export default defineConfig({
  ...base,
  testMatch: ['**/visual.e2e.spec.ts'],
  testIgnore: [],
  globalSetup: './test/e2e/support/visual-setup.ts',
  globalTeardown: './test/e2e/support/visual-teardown.ts',
  webServer: undefined, // API e web já precisam estar de pé; sem elas o setup falha na hora
  timeout: 180_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
