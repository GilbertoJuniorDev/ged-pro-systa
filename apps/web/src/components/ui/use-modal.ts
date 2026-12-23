'use client';

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { useLayer } from './layers';

const FIELD =
  'input:not([type="file"], [type="hidden"], :disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled)';
const FOCUSABLE = `${FIELD}, input[type="file"]:not(:disabled), summary, a[href], [tabindex="0"]`;

/** Primeiro campo do corpo; sem campos, o Cancelar do rodapé; sem rodapé, a própria janela. */
function initialFocus(dialog: HTMLElement): HTMLElement | null {
  return (
    dialog.querySelector<HTMLElement>('[data-autofocus]') ??
    dialog.querySelector<HTMLElement>('[data-dialog-body]')?.querySelector<HTMLElement>(FIELD) ??
    dialog.querySelector<HTMLElement>('[data-dialog-footer] button:not(:disabled)') ??
    dialog.querySelector<HTMLElement>('[data-dialog-panel]')
  );
}

/**
 * Abre o `<dialog>` como modal enquanto montado. O navegador dá o fundo inerte e a camada
 * superior; aqui ficam o foco inicial, a volta do foco e a altura útil com o teclado virtual.
 */
export function useModal(
  dialogRef: RefObject<HTMLDialogElement | null>,
  onEscape: () => void,
): () => boolean {
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const origin = document.activeElement;
    dialog.showModal();
    initialFocus(dialog)?.focus();

    return () => {
      dialog.close();
      // Depois do commit: ao descartar, o aviso e a janela saem juntos, e enquanto um deles
      // está aberto a origem é inerte e não aceita foco.
      queueMicrotask(() => {
        const perdido = !document.activeElement || document.activeElement === document.body;
        if (perdido && origin instanceof HTMLElement) origin.focus({ preventScroll: true });
      });
    };
  }, [dialogRef]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const view = window.visualViewport;
    if (!dialog || !view) return;
    // O teclado virtual cobre a página sem mudar o layout: sem isto, esconderia o rodapé.
    const update = () => {
      const coberta = view.scale === 1 && window.innerHeight - view.height > 1;
      dialog.style.top = coberta ? `${view.offsetTop}px` : '';
      dialog.style.height = coberta ? `${view.height}px` : '';
      const active = document.activeElement;
      if (coberta && active && dialog.contains(active)) active.scrollIntoView({ block: 'nearest' });
    };
    update();
    view.addEventListener('resize', update);
    view.addEventListener('scroll', update);
    return () => {
      view.removeEventListener('resize', update);
      view.removeEventListener('scroll', update);
    };
  }, [dialogRef]);

  return useLayer(true, onEscape, dialogRef);
}

/** Tab dá a volta dentro da janela; sozinho, o navegador o levaria à barra de endereço. */
export function wrapTab(event: React.KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'Tab' || event.defaultPrevented) return;
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (item) => item.tabIndex >= 0 && item.getClientRects().length > 0,
  );
  const edge = event.shiftKey ? items.at(0) : items.at(-1);
  const active = document.activeElement;
  const atStart = event.shiftKey && !items.some((item) => item === active);
  // Sem nenhum item (confirmação em envio), o foco fica na própria janela.
  if (items.length > 0 && active !== edge && !atStart) return;
  event.preventDefault();
  (event.shiftKey ? items.at(-1) : items.at(0))?.focus();
}

// A Navigation API ainda não está nos tipos do TypeScript 5.
interface TraverseEvent extends Event {
  readonly navigationType: 'push' | 'replace' | 'reload' | 'traverse';
  readonly destination: { readonly key: string };
}
interface HistoryNavigation extends EventTarget {
  traverseTo(key: string): { readonly committed: Promise<unknown>; readonly finished: Promise<unknown> };
}

/**
 * Enquanto `active`, o voltar do navegador vira um pedido de fechamento, e recarregar ou fechar
 * a aba mostra o aviso do próprio navegador. Navegação feita pelo app (router) passa livre. Sem
 * a Navigation API, o voltar segue o comportamento de sempre. `onAttempt` recebe como ir aonde a
 * pessoa queria, para trás ou para a frente no histórico: chame só com a guarda já desligada.
 */
export function useLeaveGuard(active: boolean, onAttempt: (proceed: () => void) => void): void {
  useUnsavedChanges(active);
  const onAttemptRef = useRef(onAttempt);
  useLayoutEffect(() => {
    onAttemptRef.current = onAttempt;
  });

  useEffect(() => {
    if (!active) return;
    const navigation = (window as Window & { readonly navigation?: HistoryNavigation }).navigation;
    function handleNavigate(event: Event): void {
      const { navigationType, destination } = event as TraverseEvent;
      if (navigationType !== 'traverse' || !event.cancelable) return;
      event.preventDefault();
      onAttemptRef.current(() => {
        // Uma navegação interrompida por outra rejeita as promessas; não há o que fazer.
        const { committed, finished } = navigation?.traverseTo(destination.key) ?? {};
        committed?.catch(() => undefined);
        finished?.catch(() => undefined);
      });
    }
    const handleUnload = (event: BeforeUnloadEvent) => event.preventDefault();

    navigation?.addEventListener('navigate', handleNavigate);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      navigation?.removeEventListener('navigate', handleNavigate);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [active]);
}
