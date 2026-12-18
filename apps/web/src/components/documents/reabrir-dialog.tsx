'use client';

import { useEffect, useState } from 'react';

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

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onCancel();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reabrir-titulo"
    >
      <div className="mx-4 w-full max-w-md rounded-2xl border border-border bg-surface-elevated p-6 shadow-xl">
        <p id="reabrir-titulo" className="mb-1 font-semibold text-foreground">
          {title}
        </p>
        <p className="mb-4 text-sm text-muted-foreground">{description}</p>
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
          className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isPending}
            className="cursor-pointer px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onConfirm(motivoInformado)}
            disabled={isPending || motivoInformado === ''}
            className="cursor-pointer rounded-pill bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? 'Reabrindo…' : 'Reabrir'}
          </button>
        </div>
      </div>
    </div>
  );
}
