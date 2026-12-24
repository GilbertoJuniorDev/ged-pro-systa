'use client';

import { useState } from 'react';
import { Dialog } from '@/components/ui/dialog';

const MOTIVO_MAX = 500;

interface Props {
  readonly title: string;
  readonly description: string;
  readonly isPending: boolean;
  readonly onConfirm: (motivo: string) => void;
  readonly onCancel: () => void;
}

// Reabrir Dossiê ou Arquivo: o motivo é obrigatório e fica na auditoria.
export function ReabrirDialog({ title, description, isPending, onConfirm, onCancel }: Props) {
  const [motivo, setMotivo] = useState('');
  const motivoInformado = motivo.trim();

  return (
    <Dialog
      title={title}
      description={description}
      onClose={onCancel}
      onSubmit={() => onConfirm(motivoInformado)}
      submitLabel="Reabrir"
      pendingLabel="Reabrindo…"
      submitDisabled={motivoInformado === ''}
      isPending={isPending}
      isDirty={motivo !== ''}
    >
      <div>
        <label className="mb-1 block text-sm text-muted-foreground" htmlFor="motivo-reabertura">
          Motivo da reabertura
        </label>
        <textarea
          id="motivo-reabertura"
          value={motivo}
          onChange={(event) => setMotivo(event.target.value)}
          maxLength={MOTIVO_MAX}
          rows={3}
          placeholder="Ex.: documento juntado depois do encerramento"
          className="w-full resize-none rounded-control border border-border bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring md:text-sm"
        />
      </div>
    </Dialog>
  );
}
