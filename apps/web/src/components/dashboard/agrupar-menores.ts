import type { BarListRow } from './bar-list';

const MAX_CATEGORIAS = 8;

/**
 * No máximo oito barras: as maiores e, se não couberem todas, "Outros" com a soma das demais.
 * `linhas` já vem da API da maior para a menor.
 */
export function agruparMenores(linhas: readonly BarListRow[], plural: string): readonly BarListRow[] {
  if (linhas.length <= MAX_CATEGORIAS) return linhas;
  const maiores = linhas.slice(0, MAX_CATEGORIAS - 1);
  const menores = linhas.slice(MAX_CATEGORIAS - 1);
  return [
    ...maiores,
    {
      key: 'outros',
      label: `Outros (${menores.length} ${plural})`,
      value: menores.reduce((soma, { value }) => soma + value, 0),
    },
  ];
}
