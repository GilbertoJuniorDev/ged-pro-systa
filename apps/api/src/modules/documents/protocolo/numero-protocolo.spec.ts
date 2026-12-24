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

  it('should take the ano in the instance time zone when UTC already turned the year', () => {
    // 31/12 22:30 em São Paulo ainda é o ano que termina.
    expect(anoDoProtocolo(new Date('2027-01-01T01:30:00Z'))).toBe(2026);
    expect(anoDoProtocolo(new Date('2027-01-01T03:00:00Z'))).toBe(2027);
  });
});
