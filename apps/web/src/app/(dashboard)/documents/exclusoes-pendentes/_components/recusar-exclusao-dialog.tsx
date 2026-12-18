'use client';

import { useEffect, useState } from 'react';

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

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recusar-exclusao-titulo"
    >
      <div className="mx-4 w-full max-w-md rounded-2xl border border-border bg-surface-elevated p-6 shadow-xl">
        <p id="recusar-exclusao-titulo" className="mb-1 font-semibold text-foreground">
          Recusar pedido de exclusão?
        </p>
        <p className="mb-4 text-sm text-muted-foreground">
          O documento <span className="font-medium text-foreground">&quot;{documento.nome}&quot;</span>{' '}
          continua no Acervo e o pedido é encerrado.
        </p>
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
          className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="cursor-pointer px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              if (motivoInformado !== '') onConfirm(motivoInformado);
            }}
            disabled={isPending || motivoInformado === ''}
            className="cursor-pointer rounded-pill bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? 'Recusando…' : 'Recusar pedido'}
          </button>
        </div>
      </div>
    </div>
  );
}
