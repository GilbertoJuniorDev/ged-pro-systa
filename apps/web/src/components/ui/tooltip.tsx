'use client';

import { useRef, useState, type ReactNode } from 'react';
import { useLayer } from './layers';
import { usePlacement } from './use-popover';

interface TooltipProps {
  /** O gatilho já tem este texto como nome acessível: a dica é só visual. */
  readonly label: string;
  readonly disabled?: boolean;
  readonly children: ReactNode;
}

/**
 * Dica à direita de um botão só com ícone, ao passar o mouse e no foco por teclado. Não some
 * enquanto o mouse está sobre ela e sai com Esc.
 */
export function Tooltip({ label, disabled = false, children }: TooltipProps) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [isActive, setIsActive] = useState(false);
  const isShown = isActive && !disabled;
  const hide = () => setIsActive(false);

  useLayer(isShown, hide);
  usePlacement(isShown, anchorRef, tipRef, { side: 'right', gap: 0 });

  return (
    <div
      ref={anchorRef}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'touch') setIsActive(true);
      }}
      onPointerLeave={hide}
      onFocus={(event) => {
        if (event.target.matches(':focus-visible')) setIsActive(true);
      }}
      onBlur={hide}
      onClick={hide}
    >
      {children}
      {isShown && (
        // O recuo encosta no gatilho, para o mouse passar de um à outra sem a dica sumir.
        <div ref={tipRef} popover="manual" aria-hidden="true" className="absolute z-50 bg-transparent pl-2">
          <span className="flex min-h-11 max-w-64 items-center">
            <span className="rounded-control border border-border bg-surface-elevated px-3 py-1.5 text-sm font-medium text-foreground shadow-lg">
              {label}
            </span>
          </span>
        </div>
      )}
    </div>
  );
}
