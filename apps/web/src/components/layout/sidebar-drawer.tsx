'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useModal, wrapTab } from '@/components/ui/use-modal';

/** Mesma largura de `lg` no Tailwind: a partir dela a barra lateral é fixa. */
const FIXED_SIDEBAR = '(min-width: 64rem)';

interface SidebarDrawerProps {
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** Gaveta do menu em telas pequenas. Monte para abrir; fecha por Esc, toque fora e X. */
export function SidebarDrawer({ onClose, children }: SidebarDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const isOnTop = useModal(dialogRef, onClose);
  // O toque fora que fecha um menu aberto na gaveta não fecha também a gaveta.
  const pressedOutside = useRef(false);

  // A tela cresceu (tablet girado): a barra fixa apareceu e a gaveta sobraria por cima.
  useEffect(() => {
    const media = window.matchMedia(FIXED_SIDEBAR);
    const handleChange = () => {
      if (media.matches) onCloseRef.current();
    };
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label="Menu"
      onKeyDown={wrapTab}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget && isOnTop();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && pressedOutside.current) onClose();
        pressedOutside.current = false;
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="dark fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-transparent text-sidebar-foreground backdrop:bg-background/80 backdrop:backdrop-blur-sm"
    >
      <div className="h-full w-72 max-w-[85%] animate-slide-in-left border-r border-sidebar-border bg-sidebar shadow-xl">
        {children}
      </div>
    </dialog>
  );
}
