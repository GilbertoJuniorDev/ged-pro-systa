import { formatArquivoCodigo } from './arquivo-codigo';

describe('formatArquivoCodigo', () => {
  it('should prefix the código with the sigla do departamento', () => {
    expect(formatArquivoCodigo('FIN', 2026, 1)).toBe('FIN-2026-001');
    expect(formatArquivoCodigo('RH', 2026, 7)).toBe('RH-2026-007');
  });

  it('should pad sequencia to 3 digits when below 100', () => {
    expect(formatArquivoCodigo('FIN', 2026, 1)).toBe('FIN-2026-001');
    expect(formatArquivoCodigo('FIN', 2026, 42)).toBe('FIN-2026-042');
  });

  it('should not pad sequencia when it already has 3 or more digits', () => {
    expect(formatArquivoCodigo('FIN', 2026, 100)).toBe('FIN-2026-100');
    expect(formatArquivoCodigo('FIN', 2026, 999)).toBe('FIN-2026-999');
  });

  it('should degrade gracefully past 999 without truncating the number', () => {
    expect(formatArquivoCodigo('FIN', 2026, 1000)).toBe('FIN-2026-1000');
  });

  it('should reflect a different ano across a year turnover', () => {
    expect(formatArquivoCodigo('FIN', 2027, 1)).toBe('FIN-2027-001');
  });
});
