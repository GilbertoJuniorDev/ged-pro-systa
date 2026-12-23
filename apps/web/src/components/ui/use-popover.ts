'use client';

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useLayer } from './layers';

const GAP = 8;

export interface PlacementOptions {
  /** `bottom` (padrão): abaixo do campo, ou acima se não couber. `right`: ao lado do botão. */
  readonly side?: 'bottom' | 'right';
  /** Distância até a âncora, em px. */
  readonly gap?: number;
}

function place(
  anchor: HTMLElement,
  popover: HTMLElement,
  { side = 'bottom', gap = GAP }: PlacementOptions,
): void {
  // Com o teclado virtual aberto só parte da tela está visível.
  const view = window.visualViewport;
  const viewTop = view?.offsetTop ?? 0;
  const viewBottom = viewTop + (view?.height ?? window.innerHeight);
  const viewRight = document.documentElement.clientWidth;
  const { top, bottom, left, right, width } = anchor.getBoundingClientRect();

  popover.style.setProperty('--anchor-width', `${width}px`);
  popover.style.maxWidth = `${viewRight - 2 * GAP}px`; // opção longa não sai da tela
  popover.style.maxHeight = `${viewBottom - viewTop}px`;
  const { offsetWidth, offsetHeight } = popover;
  const below = bottom + gap;
  const above = top - gap - offsetHeight;
  const fitsBelow = below + offsetHeight <= viewBottom;
  const preferred = side === 'right' ? top : fitsBelow || above < viewTop ? below : above;
  const start = side === 'right' ? right + gap : left;

  popover.style.top = `${Math.max(viewTop, Math.min(preferred, viewBottom - offsetHeight))}px`;
  popover.style.left = `${Math.max(GAP, Math.min(start, viewRight - offsetWidth - GAP))}px`;
}

/** Só a parte visual de um suspenso: abre na camada superior e acompanha a âncora. */
export function usePlacement(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  popoverRef: RefObject<HTMLElement | null>,
  { side, gap }: PlacementOptions = {},
): void {
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const popover = popoverRef.current;
    // Navegador sem a Popover API: fica o posicionamento absoluto das classes.
    if (!open || !anchor || !popover || !('showPopover' in popover)) return;
    const update = () => place(anchor, popover, { side, gap });
    Object.assign(popover.style, { position: 'fixed', inset: 'auto', margin: '0', overflowY: 'auto' });
    popover.showPopover();
    update();

    // Trocar de visão ou filtrar muda a altura. No quadro seguinte: reposicionar dentro do próprio
    // aviso muda o tamanho de novo, e o navegador acusa um erro na página.
    let frame = 0;
    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    });
    resize.observe(popover);
    document.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    };
  }, [open, anchorRef, popoverRef, side, gap]);
}

/**
 * Suspenso ancorado a um campo. Abre na camada superior do navegador (Popover API), então não
 * é cortado pela rolagem de uma janela nem por um cartão de vidro, e continua no mesmo lugar
 * do DOM, com o Tema do trecho da tela. Fecha com Esc (o foco volta ao campo) e com toque fora,
 * sem fechar a janela em volta.
 *
 * `containerRef` envolve gatilho e suspenso; o gatilho é o primeiro botão. O suspenso recebe
 * `popoverRef` e `popover="manual"`; para ter ao menos a largura do campo, use
 * `min-w-[var(--anchor-width,100%)]` (`100%` seria a largura da tela).
 */
export function usePopover(
  open: boolean,
  onClose: () => void,
  placement?: PlacementOptions,
): {
  readonly containerRef: RefObject<HTMLDivElement | null>;
  readonly popoverRef: RefObject<HTMLDivElement | null>;
  readonly closeAndRefocus: () => void;
} {
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  function closeAndRefocus(): void {
    onClose();
    // Sem rolar: a página pode ter rolado com o suspenso aberto.
    containerRef.current?.querySelector('button')?.focus({ preventScroll: true });
  }
  useLayer(open, closeAndRefocus);

  usePlacement(open, containerRef, popoverRef, placement);

  useEffect(() => {
    if (!open) return;
    function handleMouseDown(event: MouseEvent): void {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) {
        onCloseRef.current();
      }
    }
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, [open]);

  return { containerRef, popoverRef, closeAndRefocus };
}
