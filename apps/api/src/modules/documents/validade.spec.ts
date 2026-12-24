import { estaVencido } from './validade';

// 22:30 em São Paulo já é o dia seguinte em UTC.
const noDia = new Date('2026-12-19T12:00:00-03:00');
const noDiaTarde = new Date('2026-12-19T22:30:00-03:00');

describe('estaVencido', () => {
  it.each([
    ['the day before today', '2026-12-18', true],
    ['today', '2026-12-19', false],
    ['tomorrow', '2026-12-20', false],
  ])('should decide by the São Paulo day, at noon and at 22:30, when it expires %s', (_dia, validade, esperado) => {
    expect(estaVencido(validade, noDia)).toBe(esperado);
    expect(estaVencido(validade, noDiaTarde)).toBe(esperado);
  });

  it('should expire when the next São Paulo day starts', () => {
    expect(estaVencido('2026-12-19', new Date('2026-12-19T23:59:59-03:00'))).toBe(false);
    expect(estaVencido('2026-12-19', new Date('2026-12-20T00:00:00-03:00'))).toBe(true);
  });

  it('should never expire without a Validade', () => {
    expect(estaVencido(null, noDia)).toBe(false);
  });
});
