import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Arquivos que passam do setup para os testes e o teardown. Ficam numa pasta que o git e o
 * Tailwind ignoram: reescrever um arquivo que ele varre recompilaria a web no meio da
 * verificação.
 */
const WEB_ROOT = path.resolve(__dirname, '../../..');
const STATE_DIR = path.join(WEB_ROOT, 'node_modules/.cache/visual');

export const VISUAL_OUT_DIR =
  process.env['VISUAL_OUT_DIR'] ?? path.join(WEB_ROOT, 'visual-results');

export const SESSION_FILE = path.join(STATE_DIR, 'sessao.json');
export const ITEMS_FILE = path.join(STATE_DIR, 'itens.json');
export const ORIGINAL_MODE_FILE = path.join(STATE_DIR, 'modo-original.json');

export const BASE_URL = process.env['BASE_URL'] ?? 'http://localhost:3000';

export function writeJson(file: string, value: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value, null, 2), 'utf-8');
}

/** Só para arquivos escritos pelo próprio harness nesta execução. */
export function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf-8')) as T;
}
