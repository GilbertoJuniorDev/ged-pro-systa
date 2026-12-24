import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { request } from '@playwright/test';

import { connectApi } from './visual-api';
import { createModeSwitcher } from './visual-mode';
import { buildReport, type CaptureResult, type SkippedScreen } from './visual-report';
import { BASE_URL, ORIGINAL_MODE_FILE, readJson, SESSION_FILE, VISUAL_OUT_DIR } from './visual-state';

/** Roda também quando há testes com falha ou Ctrl+C. O modo volta antes de qualquer outra coisa. */
export default async function teardown(): Promise<void> {
  // Sem sessão o setup nem chegou a trocar o modo: não há o que restaurar nem relatar.
  if (!existsSync(SESSION_FILE)) return;
  const web = await request.newContext({ baseURL: BASE_URL, storageState: SESSION_FILE });
  try {
    await createModeSwitcher(await connectApi(web), ORIGINAL_MODE_FILE).restore();
  } finally {
    await web.dispose();
    rmSync(SESSION_FILE, { force: true });
    const files = readdirSync(VISUAL_OUT_DIR).sort();
    const read = <T>(suffix: string): T[] =>
      files.filter((f) => f.endsWith(suffix)).map((f) => readJson<T>(path.join(VISUAL_OUT_DIR, f)));
    const report = buildReport(
      read<CaptureResult | SkippedScreen>('.json').filter((r): r is CaptureResult => 'theme' in r),
      read<SkippedScreen>('.skip.json'),
    );
    writeFileSync(path.join(VISUAL_OUT_DIR, 'report.md'), report, 'utf-8');
  }
}
