'use client';

import { useEffect } from 'react';
import { usePendencias } from '@/hooks/use-pendencias';
import type { SelectableDepartment } from './department-cards';
import type { PendenciasDoCartao } from './resumo-do-cartao';

/**
 * O que cada cartão diz das pendências. Os cartões não esperam por elas; se a contagem trouxer outros
 * departamentos, o alcance da pessoa mudou com a tela aberta, e a lista é pedida de novo.
 */
export function usePendenciasDosCartoes(
  departamentos: readonly SelectableDepartment[] | null,
  atualizar: () => void,
): (departamentoId: string) => PendenciasDoCartao {
  const { data, isError, isFetchedAfterMount } = usePendencias((departamentos?.length ?? 0) > 0);
  // O que ficou de uma visita anterior, ou de antes de uma falha, já não vale.
  const linhas = isError || !isFetchedAfterMount ? undefined : data;

  const ids = (lista: readonly string[]) => [...lista].sort().join();
  const contados = linhas && ids(linhas.map(({ departamentoId }) => departamentoId));
  const mostrados = ids(departamentos?.map(({ id }) => id) ?? []);
  const mudou = contados !== undefined && contados !== mostrados;
  useEffect(() => {
    if (mudou) atualizar();
    // Uma vez a cada mudança, e não a cada desenho da tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mudou, contados]);

  return (departamentoId) =>
    linhas?.find((linha) => linha.departamentoId === departamentoId) ?? (isError || linhas ? 'indisponivel' : 'contando');
}
