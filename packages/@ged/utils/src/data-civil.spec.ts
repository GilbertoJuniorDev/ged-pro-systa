import { anoNoFusoDaInstancia, hojeNoFusoDaInstancia } from './data-civil';

describe('hojeNoFusoDaInstancia', () => {
  it('should return the São Paulo calendar date when UTC has already turned the day', () => {
    // 31/12/2026 22:30 em São Paulo (UTC-3) = 01/01/2027 01:30 UTC.
    expect(hojeNoFusoDaInstancia(new Date('2027-01-01T01:30:00Z'))).toBe('2026-12-31');
  });

  it('should return the same day when São Paulo and UTC agree', () => {
    expect(hojeNoFusoDaInstancia(new Date('2026-06-15T12:00:00Z'))).toBe('2026-06-15');
  });

  it('should zero-pad month and day', () => {
    expect(hojeNoFusoDaInstancia(new Date('2026-03-05T15:00:00Z'))).toBe('2026-03-05');
  });
});

describe('anoNoFusoDaInstancia', () => {
  it('should keep the previous year on New Year eve night in São Paulo', () => {
    expect(anoNoFusoDaInstancia(new Date('2027-01-01T02:59:00Z'))).toBe(2026);
  });

  it('should turn the year at São Paulo midnight', () => {
    expect(anoNoFusoDaInstancia(new Date('2027-01-01T03:00:00Z'))).toBe(2027);
  });
});
