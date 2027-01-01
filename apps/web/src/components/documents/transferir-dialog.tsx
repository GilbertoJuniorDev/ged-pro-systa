'use client';

import { useState } from 'react';
import type { DocumentDto } from '@/types';
import { useTransferDocument } from '@/hooks/use-documents';
import { rotuloClasseDoDocumento } from '@/lib/classes';
import { formatarDataCivil } from '@/lib/utils';
import { CampoDeTexto } from '@/components/gestao-documental/campo-de-texto';
import { Dialog } from '@/components/ui/dialog';

interface Props {
  readonly documento: DocumentDto;
  readonly onClose: () => void;
}

/** Confirma a transferência da Fase Corrente para a Intermediária (GED). Antes do prazo, com justificativa. */
export function TransferirDialog({ documento, onClose }: Props) {
  const transferir = useTransferDocument();
  const [justificativa, setJustificativa] = useState('');
  const antesDoPrazo = !documento.aptoTransferencia;
  const texto = justificativa.trim();

  return (
    <Dialog
      compact
      title="Transferir documento?"
      description={
        <>
          <p className="mb-4">
            O documento <span className="font-medium text-foreground">&quot;{documento.nome}&quot;</span>{' '}
            será movido da Fase Corrente para a Intermediária. Esta ação registra a data de
            transferência e não pode ser desfeita por aqui.
          </p>
          <dl className="space-y-1.5 rounded-control bg-foreground/10 px-3 py-2.5">
            <div className="flex justify-between gap-4">
              <dt>Classe</dt>
              <dd className="min-w-0 break-words text-right text-foreground">
                {rotuloClasseDoDocumento(documento)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Vencimento</dt>
              <dd className="text-right text-foreground">
                {documento.vencimentoCorrente ? formatarDataCivil(documento.vencimentoCorrente) : '—'}
              </dd>
            </div>
          </dl>
        </>
      }
      submitLabel="Transferir"
      pendingLabel="Transferindo…"
      isPending={transferir.isPending}
      submitDisabled={antesDoPrazo && texto === ''}
      isDirty={justificativa !== ''}
      onSubmit={() =>
        transferir.mutate(
          { id: documento.id, ...(antesDoPrazo && { justificativa: texto }) },
          { onSuccess: onClose },
        )
      }
      onClose={onClose}
    >
      {antesDoPrazo && (
        <CampoDeTexto
          label="Justificativa"
          value={justificativa}
          onChange={setJustificativa}
          required
          hint="O documento ainda não cumpriu o prazo da Fase Corrente."
          placeholder="Ex.: falta de espaço na sala"
        />
      )}
    </Dialog>
  );
}
