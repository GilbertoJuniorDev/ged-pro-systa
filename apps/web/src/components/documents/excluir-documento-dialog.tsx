'use client';

import { useEffect, useState } from 'react';
import { useDeleteDocument } from '@/hooks/use-documents';
import { useSolicitarExclusao } from '@/hooks/use-exclusao-pendente';
import { useModoUso } from '@/hooks/use-modo-uso';

const MOTIVO_MAX = 500;

interface Props {
  readonly documento: { readonly id: string; readonly nome: string };
  readonly onClose: () => void;
  readonly onExcluido?: () => void;
}

// RED: exclusão direta — o Documento vai para a Lixeira, com motivo obrigatório.
// GED: pedido de exclusão, com motivo — só vai para a Lixeira se outro usuário aprovar.
export function ExcluirDocumentoDialog({ documento, onClose, onExcluido }: Props) {
  const { isGed } = useModoUso();
  const excluirDireto = useDeleteDocument();
  const solicitar = useSolicitarExclusao();
  const excluir = isGed ? solicitar : excluirDireto;
  const [motivo, setMotivo] = useState('');
  const motivoInformado = motivo.trim();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function confirmar(): void {
    if (motivoInformado === '') return;
    const opcoes = { onSuccess: () => onExcluido?.(), onSettled: onClose };
    if (isGed) {
      solicitar.mutate({ id: documento.id, motivo: motivoInformado }, opcoes);
    } else {
      excluirDireto.mutate({ id: documento.id, motivo: motivoInformado }, opcoes);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excluir-documento-titulo"
    >
      <div className="mx-4 w-full max-w-md rounded-2xl border border-border bg-surface-elevated p-6 shadow-xl">
        <p id="excluir-documento-titulo" className="mb-1 font-semibold text-foreground">
          {isGed ? 'Pedir exclusão do documento?' : 'Excluir documento?'}
        </p>
        {isGed ? (
          <p className="mb-4 text-sm text-muted-foreground">
            Use só para documento protocolado por erro. O documento{' '}
            <span className="font-medium text-foreground">&quot;{documento.nome}&quot;</span> fica com
            exclusão pendente e só vai para a Lixeira depois que outro usuário aprovar o pedido.
          </p>
        ) : (
          <p className="mb-4 text-sm text-muted-foreground">
            O documento <span className="font-medium text-foreground">&quot;{documento.nome}&quot;</span>{' '}
            vai para a Lixeira e pode ser restaurado em até 30 dias. Depois disso, ele e o arquivo
            enviado são apagados definitivamente.
          </p>
        )}
        <label className="mb-1 block text-sm text-muted-foreground" htmlFor="motivo-exclusao">
          Motivo da exclusão
        </label>
        <textarea
          id="motivo-exclusao"
          value={motivo}
          onChange={(event) => setMotivo(event.target.value)}
          maxLength={MOTIVO_MAX}
          rows={3}
          placeholder="Ex.: protocolado em duplicidade"
          className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={excluir.isPending}
            className="cursor-pointer px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={confirmar}
            disabled={excluir.isPending || motivoInformado === ''}
            className="cursor-pointer rounded-pill bg-danger px-4 py-2 text-sm text-background transition-colors hover:bg-danger/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isGed
              ? excluir.isPending
                ? 'Enviando pedido…'
                : 'Pedir exclusão'
              : excluir.isPending
                ? 'Excluindo…'
                : 'Excluir'}
          </button>
        </div>
      </div>
    </div>
  );
}
