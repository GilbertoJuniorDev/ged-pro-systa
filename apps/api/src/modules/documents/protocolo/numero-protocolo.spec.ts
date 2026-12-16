import { anoDoProtocolo, formatarNumeroProtocolo } from './numero-protocolo';

describe('Número de protocolo', () => {
  it.each([
    [2026, 1, '2026/000001'],
    [2026, 42, '2026/000042'],
    [2027, 999999, '2027/999999'],
  ])('should format ano %i, sequência %i as %s', (ano, sequencia, esperado) => {
    expect(formatarNumeroProtocolo(ano, sequencia)).toBe(esperado);
  });

  it('should refuse a sequência beyond the 6 digits of the format', () => {
    expect(() => formatarNumeroProtocolo(2026, 1_000_000)).toThrow();
  });

  it('should take the ano in UTC, like created_at in the backfill', () => {
    expect(anoDoProtocolo(new Date('2026-12-31T23:59:59Z'))).toBe(2026);
    expect(anoDoProtocolo(new Date('2027-01-01T00:00:00Z'))).toBe(2027);
  });
});
