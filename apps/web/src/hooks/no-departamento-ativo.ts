/**
 * Os filtros de uma lista, um total ou uma fila do Acervo. A API exige o departamento em todas: aqui ele é
 * sempre informado, vai na `queryKey`, e enquanto não se sabe qual é não há o que pedir.
 */
export type NoDepartamento<Filtros> = Omit<Filtros, 'departamentoId'> & {
  readonly departamentoId: string | undefined;
};

/**
 * `placeholderData` dos totais: ao trocar de filtro, os anteriores ficam até os novos chegarem. Os de outro
 * departamento, nunca.
 */
export function anterioresDoDepartamento(departamentoId: string | undefined) {
  return <Totais>(
    anteriores: Totais | undefined,
    consulta: { readonly queryKey: readonly unknown[] } | undefined,
  ): Totais | undefined => {
    const filtros = consulta?.queryKey.at(-1);
    const doMesmo =
      typeof filtros === 'object' &&
      filtros !== null &&
      'departamentoId' in filtros &&
      filtros.departamentoId === departamentoId;
    return doMesmo ? anteriores : undefined;
  };
}
