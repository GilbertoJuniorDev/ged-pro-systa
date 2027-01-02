import { useState } from 'react';
import type { ItemGestaoDto } from '@ged/types';
import { chaveDoItem } from './itens';

/** Itens escolhidos numa lista com páginas. Guarda os itens: os de outras páginas já não estão na lista. */
export function useSelecaoDeItens(pagina: readonly ItemGestaoDto[] = []) {
  const [guardados, setGuardados] = useState<readonly ItemGestaoDto[]>([]);
  // O que está na página vale como a API o devolveu por último.
  const itens = guardados.map((item) => pagina.find((atual) => chaveDoItem(atual) === chaveDoItem(item)) ?? item);

  return {
    itens,
    chaves: itens.map(chaveDoItem),
    selecionar: (chaves: readonly string[]) =>
      setGuardados((atuais) =>
        chaves.flatMap((chave) => [...pagina, ...atuais].find((item) => chaveDoItem(item) === chave) ?? []),
      ),
    limpar: () => setGuardados([]),
  };
}
