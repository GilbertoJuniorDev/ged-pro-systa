import { useState } from 'react';
import type { SituacaoNaFila } from '@/types';

export interface ItemDaFila extends SituacaoNaFila {
  readonly id: string;
  readonly nome: string;
  readonly departamentoId: string | null;
}

/**
 * Itens escolhidos numa lista da fila. Guarda os itens, e não só os ids: os de outras páginas
 * já não estão na lista quando o lote é enviado.
 */
export function useSelecaoDaFila(pagina: readonly ItemDaFila[]) {
  const [itens, setItens] = useState<readonly ItemDaFila[]>([]);

  return {
    itens,
    ids: itens.map(({ id }) => id),
    selecionar: (ids: readonly string[]) =>
      setItens((atuais) =>
        ids.flatMap((id) => [...atuais, ...pagina].find((item) => item.id === id) ?? []),
      ),
    tirar: (ids: readonly string[]) =>
      setItens((atuais) => atuais.filter(({ id }) => !ids.includes(id))),
  };
}
