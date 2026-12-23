import { CHART_COLORS } from './chart-colors';

describe('CHART_COLORS', () => {
  it('should take every colour from the semantic tokens, never from a literal', () => {
    for (const cor of Object.values(CHART_COLORS)) {
      expect(cor).toMatch(/^var\(--ged-[a-z-]+\)$/);
    }
  });

  it('should paint the series with the Paleta primary', () => {
    expect(CHART_COLORS.series).toBe('var(--ged-primary)');
  });
});
