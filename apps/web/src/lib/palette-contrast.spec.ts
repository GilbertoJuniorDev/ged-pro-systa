import { DEFAULT_PALETTE } from '@ged/types';
import { formatContrastRatio, lowContrastWarnings } from './palette-contrast';

// As frases e os Temas são exercitados em `contrast-notice.spec.tsx`; aqui ficam os limites.
describe('formatContrastRatio', () => {
  it.each([
    [1, '1,0:1'],
    [4.44, '4,4:1'],
    [4.49, '4,4:1'],
    [4.5, '4,5:1'],
    [4.54, '4,5:1'],
    [21, '21,0:1'],
  ])('should write %d as %s, never rounding up to the minimum', (ratio, texto) => {
    expect(formatContrastRatio(ratio)).toBe(texto);
  });
});

describe('lowContrastWarnings', () => {
  it('should warn below 4,5:1 and accept from there on', () => {
    // Branco sobre #777777: 4,48:1; sobre #767676: 4,54:1.
    expect(lowContrastWarnings({ ...DEFAULT_PALETTE, primaryColor: '#777777' }, false)).toHaveLength(1);
    expect(lowContrastWarnings({ ...DEFAULT_PALETTE, primaryColor: '#767676' }, false)).toEqual([]);
  });

  it('should never warn about a Systa color, however it is written', () => {
    const maiusculas = {
      ...DEFAULT_PALETTE,
      primaryColor: DEFAULT_PALETTE.primaryColor.toUpperCase(),
      secondaryColor: DEFAULT_PALETTE.secondaryColor.toUpperCase(),
    };

    expect(lowContrastWarnings(maiusculas, true)).toEqual([]);
  });

  it('should still warn about the other color when only one is of Systa', () => {
    const avisos = lowContrastWarnings({ ...DEFAULT_PALETTE, primaryColor: '#facc15' }, false);

    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('cor primária (#facc15)');
  });
});
