'use client';

import { useState } from 'react';
import { Dialog } from '@/components/ui/dialog';

const MOTIVO_MAX = 500;

interface Props {
  readonly documento: { readonly nome: string };
  readonly isPending: boolean;
  readonly onConfirm: (motivo: string) => void;
  readonly onClose: () => void;
}

// Recusa do pedido de exclusão: motivo obrigatório (vai para a auditoria).
export function RecusarExclusaoDialog({ documento, isPending, onConfirm, onClose }: Props) {
  const [motivo, setMotivo] = useState('');
  const motivoInformado = motivo.trim();

  return (
    <Dialog
      title="Recusar pedido de exclusão?"
      description={
        <p>
          O documento <span className="font-medium text-foreground">&quot;{documento.nome}&quot;</span>{' '}
          continua no Acervo e o pedido é encerrado.
        </p>
      }
      onClose={onClose}
      onSubmit={() => onConfirm(motivoInformado)}
      submitLabel="Recusar pedido"
      pendingLabel="Recusando…"
      submitDisabled={motivoInformado === ''}
      isPending={isPending}
      isDirty={motivo !== ''}
    >
      <div>
        <label className="mb-1 block text-sm text-muted-foreground" htmlFor="motivo-recusa">
          Motivo da recusa
        </label>
        <textarea
          id="motivo-recusa"
          value={motivo}
          onChange={(event) => setMotivo(event.target.value)}
          maxLength={MOTIVO_MAX}
          rows={3}
          placeholder="Ex.: documento protocolado corretamente"
          className="w-full resize-none rounded-control border border-border bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring md:text-sm"
        />
      </div>
    </Dialog>
  );
}
