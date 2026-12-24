import { MODO_USO, type ModoUso } from '@ged/types';
import { THEME_MODES, type ThemeMode } from '@ged/utils';

import { splitList } from './visual-screens';

/** Combinações em que cada tela é verificada. Filtros: VISUAL_WIDTHS, _THEMES e _MODES. */
export interface VisualMatrix {
  readonly widths: readonly number[];
  readonly themes: readonly ThemeMode[];
  readonly modes: readonly ModoUso[];
}

const DEFAULT_WIDTHS = [375, 768, 1024, 1440];

/** Valor desconhecido é erro: ignorá-lo daria um "passou" que cobre menos que o pedido. */
function pick<T extends string>(name: string, raw: string | undefined, allowed: readonly T[]): T[] {
  const wanted = splitList(raw).map((item) => item.toLowerCase());
  if (wanted.length === 0) return [...allowed];
  const unknown = wanted.filter((item) => !allowed.some((a) => a.toLowerCase() === item));
  if (unknown.length > 0) {
    throw new Error(`${name}: valor inválido "${unknown.join(', ')}". Use ${allowed.join(', ')}.`);
  }
  return allowed.filter((a) => wanted.includes(a.toLowerCase()));
}

function parseWidths(raw: string | undefined): number[] {
  const wanted = splitList(raw);
  if (wanted.length === 0) return DEFAULT_WIDTHS;
  const widths = wanted.map(Number);
  if (widths.some((width) => !Number.isInteger(width) || width <= 0)) {
    throw new Error(`VISUAL_WIDTHS: larguras inválidas "${raw}". Use px inteiros, ex.: 375,1440.`);
  }
  return [...new Set(widths)].sort((a, b) => a - b);
}

export function parseMatrix(env: Readonly<Record<string, string | undefined>>): VisualMatrix {
  return {
    widths: parseWidths(env['VISUAL_WIDTHS']),
    themes: pick('VISUAL_THEMES', env['VISUAL_THEMES'], THEME_MODES),
    modes: pick('VISUAL_MODES', env['VISUAL_MODES'], Object.values(MODO_USO)),
  };
}
