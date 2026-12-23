import { DEFAULT_PALETTE } from '@ged/types';
import { contrastRatio, deriveSemanticTokens, WCAG_AA_CONTRAST, type Palette } from '@ged/utils';

const WHITE = '#ffffff';

const sameColor = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** "3,9:1". Uma razão reprovada nunca é arredondada para o mínimo. */
export function formatContrastRatio(ratio: number): string {
  const rounded = Math.round(ratio * 10) / 10;
  const shown = ratio < WCAG_AA_CONTRAST ? Math.min(rounded, WCAG_AA_CONTRAST - 0.1) : rounded;
  return `${shown.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}:1`;
}

/**
 * Combinações da Paleta abaixo de 4,5:1, em frases com a razão. As cores padrão da Systa nunca
 * viram aviso: são do produto, e o ajuste delas aparece como nota (decisão da #28).
 *
 * `darkTheme`: a Aparência também é vista no Tema escuro (a do Portal, não).
 */
export function lowContrastWarnings(palette: Palette, darkTheme: boolean): string[] {
  const minimum = `; o mínimo recomendado é ${formatContrastRatio(WCAG_AA_CONTRAST)}.`;
  const warnings = (
    [
      ['primária', palette.primaryColor, DEFAULT_PALETTE.primaryColor],
      ['secundária', palette.secondaryColor, DEFAULT_PALETTE.secondaryColor],
    ] as const
  ).flatMap(([name, color, systaColor]) => {
    const ratio = contrastRatio(WHITE, color);
    if (ratio >= WCAG_AA_CONTRAST || sameColor(color, systaColor)) return [];
    return [`O texto branco sobre a cor ${name} (${color}) tem contraste ${formatContrastRatio(ratio)}${minimum}`];
  });

  // Quase nenhuma primária serve aos dois Temas: no escuro só avisa quando o tom usado fica
  // bem diferente do escolhido.
  const dark = deriveSemanticTokens(palette, 'dark');
  if (
    darkTheme &&
    dark.primaryAdjustment === 'large' &&
    !sameColor(palette.primaryColor, DEFAULT_PALETTE.primaryColor)
  ) {
    const ratio = contrastRatio(palette.primaryColor, dark.tokens.surface);
    warnings.push(
      `A cor primária (${palette.primaryColor}) sobre o fundo do Tema escuro tem contraste ${formatContrastRatio(ratio)}${minimum}`,
    );
  }
  return warnings;
}
