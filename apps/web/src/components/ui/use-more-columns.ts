'use client';

import { useCallback, useState } from 'react';

/**
 * Se ainda há colunas escondidas à direita de uma moldura com rolagem lateral própria. Ponha
 * `frameRef` nela; a medida acompanha a rolagem, a largura da tela e o conteúdo.
 */
export function useMoreColumns(): {
  readonly frameRef: (frame: HTMLElement | null) => (() => void) | undefined;
  readonly hasMore: boolean;
} {
  const [hasMore, setHasMore] = useState(false);

  const frameRef = useCallback((frame: HTMLElement | null) => {
    if (!frame || typeof ResizeObserver === 'undefined') return undefined;
    // Um pixel de folga: com zoom, as medidas não são inteiras.
    const measure = () => setHasMore(frame.scrollWidth - frame.clientWidth - frame.scrollLeft > 1);
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    for (const child of frame.children) observer.observe(child);
    frame.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      frame.removeEventListener('scroll', measure);
    };
  }, []);

  return { frameRef, hasMore };
}
