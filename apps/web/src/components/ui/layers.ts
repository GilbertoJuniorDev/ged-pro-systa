'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Pilha do que está aberto por cima da página: janelas (`Dialog`) e suspensos (`usePopover`).
 * Regra única do app: Esc e toque fora valem só para a camada de cima.
 */
interface Layer {
  readonly onEscape: () => void;
  /** Preenchido pelas janelas: trava a rolagem da página e hospeda os avisos (toasts). */
  readonly dialog: HTMLDialogElement | null;
}

const layers: Layer[] = [];
let toasterHost: HTMLElement | null = null;
/** Onde os avisos moram sem janela aberta; `null` é o `<body>`. */
let toasterHome: HTMLElement | null = null;

// Captura: chega antes do `cancel` nativo do <dialog>.
function handleKeyDown(event: KeyboardEvent): void {
  const top = layers.at(-1);
  if (event.key !== 'Escape' || event.isComposing || !top) return;
  event.preventDefault();
  event.stopPropagation();
  top.onEscape();
}

/**
 * Uma janela modal cobre e torna inerte tudo fora dela, inclusive os avisos. Por isso eles
 * moram dentro da janela de cima enquanto houver uma.
 */
function syncPage(): void {
  const dialogs = layers.flatMap((layer) => layer.dialog ?? []);
  const host = dialogs.at(-1) ?? toasterHome ?? document.body;
  if (toasterHost && toasterHost.parentElement !== host) host.append(toasterHost);

  const root = document.documentElement;
  if (dialogs.length === 0) {
    root.style.removeProperty('overflow');
    root.style.removeProperty('padding-right');
  } else if (root.style.overflow !== 'hidden') {
    const scrollbar = window.innerWidth - root.clientWidth;
    root.style.overflow = 'hidden';
    if (scrollbar > 0) root.style.paddingRight = `${scrollbar}px`;
  }
}

/** Elemento onde os avisos são montados; acompanha a janela de cima. */
export function getToasterHost(): HTMLElement {
  if (!toasterHost) {
    toasterHost = document.createElement('div');
    syncPage();
  }
  return toasterHost;
}

/**
 * Enquanto montado, os avisos fora de janela saem no elemento do `ref`, com os tokens dele. Para um
 * trecho com Aparência própria, como o Portal.
 */
export function useToasterHome(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    toasterHome = ref.current;
    syncPage();
    return () => {
      // Antes de o trecho sair do DOM, para não levar os avisos junto.
      toasterHome = null;
      syncPage();
    };
  }, [ref]);
}

/** Empilha uma camada enquanto `open`. Devolve se ela é a de cima agora. */
export function useLayer(
  open: boolean,
  onEscape: () => void,
  dialogRef?: RefObject<HTMLDialogElement | null>,
): () => boolean {
  const layerRef = useRef<Layer | null>(null);
  const onEscapeRef = useRef(onEscape);
  useLayoutEffect(() => {
    onEscapeRef.current = onEscape;
  });

  useLayoutEffect(() => {
    if (!open) return;
    const layer: Layer = { onEscape: () => onEscapeRef.current(), dialog: dialogRef?.current ?? null };
    layerRef.current = layer;
    if (layers.length === 0) document.addEventListener('keydown', handleKeyDown, true);
    layers.push(layer);
    syncPage();
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      if (layers.length === 0) document.removeEventListener('keydown', handleKeyDown, true);
      syncPage();
    };
  }, [open, dialogRef]);

  return () => layerRef.current !== null && layers.at(-1) === layerRef.current;
}
