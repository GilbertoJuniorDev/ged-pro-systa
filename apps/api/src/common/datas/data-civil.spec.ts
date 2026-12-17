import { dataCivil, hojeComoData } from './data-civil';

// O TypeORM grava colunas `date` a partir dos campos locais do Date (getFullYear/
// getMonth/getDate): é por eles que o dia civil gravado é conferido.
function diaLocal(data: Date): string {
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${data.getFullYear()}-${mes}-${dia}`;
}

describe('hojeComoData', () => {
  it('should carry the São Paulo calendar day when UTC already turned the year', () => {
    expect(diaLocal(hojeComoData(new Date('2027-01-01T01:30:00Z')))).toBe('2026-12-31');
  });
});

describe('dataCivil', () => {
  it('should keep the informed calendar day', () => {
    expect(diaLocal(dataCivil('2026-02-28'))).toBe('2026-02-28');
  });
});
