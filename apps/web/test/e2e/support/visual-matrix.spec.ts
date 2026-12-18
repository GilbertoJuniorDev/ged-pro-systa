import { parseMatrix } from './visual-matrix';

describe('parseMatrix', () => {
  it('should cover the four widths, both themes and both modes by default', () => {
    expect(parseMatrix({})).toEqual({
      widths: [375, 768, 1024, 1440],
      themes: ['light', 'dark'],
      modes: ['RED', 'GED'],
    });
  });

  it('should apply the filters', () => {
    expect(
      parseMatrix({ VISUAL_WIDTHS: '1440, 375', VISUAL_THEMES: 'dark', VISUAL_MODES: 'ged' }),
    ).toEqual({ widths: [375, 1440], themes: ['dark'], modes: ['GED'] });
  });

  it.each([
    [{ VISUAL_WIDTHS: 'abc' }, 'VISUAL_WIDTHS'],
    [{ VISUAL_WIDTHS: '0' }, 'VISUAL_WIDTHS'],
    [{ VISUAL_THEMES: 'escuro' }, 'VISUAL_THEMES'],
    [{ VISUAL_MODES: 'AZUL' }, 'VISUAL_MODES'],
  ])('should reject %j instead of silently covering less', (env, name) => {
    expect(() => parseMatrix(env)).toThrow(name);
  });
});
