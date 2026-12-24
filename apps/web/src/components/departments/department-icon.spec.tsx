import { render } from '@testing-library/react';
import { DEPARTMENT_COLORS, DEPARTMENT_ICONS } from '@ged/types';
import { DepartmentIcon } from './department-icon';
import { COLOR_LABELS, searchDepartmentIcons } from './department-options';

// `string`: o banco pode trazer um valor que esta versão da tela não conhece.
function desenho(icone?: string | null): string | undefined {
  const department = JSON.parse(JSON.stringify({ icone }));
  return render(<DepartmentIcon department={department} />).container.querySelector('svg')?.innerHTML;
}

describe('DepartmentIcon', () => {
  it('should draw a different icon for each option, none equal to the neutral one', () => {
    const desenhos = [undefined, ...DEPARTMENT_ICONS].map((icone) => desenho(icone));

    expect(desenhos.every(Boolean)).toBe(true);
    expect(new Set(desenhos).size).toBe(DEPARTMENT_ICONS.length + 1);
  });

  it.each([null, undefined, 'icone-de-outra-versao', 'toString'])('should draw the neutral icon for %p', (icone) => {
    expect(desenho(icone)).toBe(desenho());
  });
});

describe('opções de ícone e cor', () => {
  it('should name every icon and colour, without repeating', () => {
    const icones = searchDepartmentIcons('').map(({ label }) => label);

    expect(icones).toHaveLength(DEPARTMENT_ICONS.length);
    expect(new Set(icones).size).toBe(DEPARTMENT_ICONS.length);
    expect(new Set(DEPARTMENT_COLORS.map((cor) => COLOR_LABELS[cor])).size).toBe(DEPARTMENT_COLORS.length);
  });

  it.each([
    ['caminhao', 'Caminhão'],
    ['  CALCULADORA ', 'Calculadora'],
    ['jurídico', 'Balança'],
    ['juridico', 'Balança'],
    ['rh', 'Pessoas'],
  ])('should find by name or subject, without case or accents: %p', (busca, esperado) => {
    expect(searchDepartmentIcons(busca).map(({ label }) => label)).toContain(esperado);
  });

  it('should match the start of words, not their middle', () => {
    const achados = searchDepartmentIcons('ti').map(({ label }) => label);

    expect(achados).toEqual(['Computador', 'Servidor']); // não "logísTIca"
  });

  it('should find nothing for an unknown text', () => {
    expect(searchDepartmentIcons('xyz')).toEqual([]);
  });
});
