import { prefixoDoCodigoDeArquivo } from './arquivo-codigo';

describe('prefixoDoCodigoDeArquivo', () => {
  it('should join the sigla do departamento and the ano, ready for the sequência', () => {
    expect(prefixoDoCodigoDeArquivo('FIN', 2026)).toBe('FIN-2026-');
    expect(prefixoDoCodigoDeArquivo('RH', 2027)).toBe('RH-2027-');
  });
});
