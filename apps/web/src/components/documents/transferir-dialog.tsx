'use client';

import type { DocumentDto } from '@/types';
import { useTransferDocument } from '@/hooks/use-documents';
import { rotuloClasseDoDocumento } from '@/lib/classes';
import { formatarDataCivil } from '@/lib/utils';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

interface Props {
  readonly documento: DocumentDto;
  readonly onClose: () => void;
}

/** Confirma a transferência da Fase Corrente para a Intermediária (GED). */
export function TransferirDialog({ documento, onClose }: Props) {
  const transferir = useTransferDocument();

  return (
    <ConfirmDialog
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
      confirmLabel="Transferir"
      pendingLabel="Transferindo…"
      isPending={transferir.isPending}
      onConfirm={() => transferir.mutate(documento.id, { onSuccess: onClose })}
      onCancel={onClose}
    />
  );
}
