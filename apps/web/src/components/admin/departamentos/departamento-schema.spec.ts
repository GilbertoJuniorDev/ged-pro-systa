import { siglaSchema } from './departamento-schema';

describe('siglaSchema', () => {
  it('normaliza a sigla para maiúsculas sem espaços nas pontas', () => {
    expect(siglaSchema.parse(' fin ')).toBe('FIN');
  });

  it.each(['', 'F', 'FI N', 'FIN-1', 'ABCDEFGHIJK'])('rejeita a sigla %p', (sigla) => {
    expect(siglaSchema.safeParse(sigla).success).toBe(false);
  });

  it('aceita de 2 a 10 letras ou dígitos', () => {
    expect(siglaSchema.parse('RH')).toBe('RH');
    expect(siglaSchema.parse('TI2')).toBe('TI2');
  });
});
