'use client';

import type { ReactNode } from 'react';
import { Dialog } from './dialog';

interface Props {
  readonly title: string;
  readonly description: ReactNode;
  readonly confirmLabel: string;
  readonly pendingLabel: string;
  /** Troque quando "Cancelar" se confundir com a própria ação. */
  readonly cancelLabel?: string;
  readonly tone?: 'danger' | 'default';
  readonly isPending: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/** Pergunta curta, sem dados a preencher. O foco começa no Cancelar. */
export function ConfirmDialog({ confirmLabel, onConfirm, onCancel, ...props }: Props) {
  return (
    <Dialog compact {...props} submitLabel={confirmLabel} onSubmit={onConfirm} onClose={onCancel} />
  );
}
