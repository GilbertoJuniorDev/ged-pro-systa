'use client';

import { useCallback, useSyncExternalStore } from 'react';

/** Largura a partir da qual as janelas deixam de ocupar a tela inteira (`md` do Tailwind). */
export const FROM_TABLET = '(min-width: 48rem)';

/**
 * Se a tela casa com `query`; no servidor, sim. Só para o que aparece depois de um ato da pessoa
 * (janela ou painel): o que está na tela ao abrir a página se decide em CSS, para ela não saltar.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => true,
  );
}
