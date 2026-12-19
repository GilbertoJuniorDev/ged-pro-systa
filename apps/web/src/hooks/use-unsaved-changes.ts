'use client';

import { useEffect } from 'react';

const sources = new Set<symbol>();

/** Há dados digitados e não salvos na tela ou numa janela aberta. */
export function hasUnsavedChanges(): boolean {
  return sources.size > 0;
}

/** Declara os dados não salvos de um formulário. As janelas base já o fazem sozinhas. */
export function useUnsavedChanges(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const source = Symbol('unsaved-changes');
    sources.add(source);
    return () => {
      sources.delete(source);
    };
  }, [active]);
}
