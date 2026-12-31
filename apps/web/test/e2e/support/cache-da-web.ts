import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import type { Page } from '@playwright/test';

import { BASE_URL } from './visual-state';

const MANIFESTO = path.resolve(__dirname, '../../../.next/prerender-manifest.json');

/** O id do modo de rascunho do site compilado nesta pasta. */
function idDoRascunho(): string | undefined {
  if (!existsSync(MANIFESTO)) return undefined;
  const { preview } = JSON.parse(readFileSync(MANIFESTO, 'utf-8')) as { preview?: { previewModeId?: string } };
  return preview?.previewModeId;
}

/**
 * Faz este navegador receber a Aparência de agora. O servidor da web a guarda por até 60 s: salvar
 * pela tela a renova na hora, mas mudá-la direto na API, como estes testes fazem, não. No site
 * compilado vale o cookie do modo de rascunho do Next, que lê sem o cache e nada grava nele; no de
 * desenvolvimento, `no-cache` no pedido da página. Que salvar pela tela renova está em `aparencia.e2e.spec.ts`.
 */
export async function semCacheDaWeb(page: Page, rota: string): Promise<void> {
  const id = idDoRascunho();
  if (id) await page.context().addCookies([{ name: '__prerender_bypass', value: id, url: BASE_URL }]);
  await page.route(
    (url) => url.pathname === rota.split('?')[0],
    (route) => route.continue({ headers: { ...route.request().headers(), 'cache-control': 'no-cache' } }),
  );
}
