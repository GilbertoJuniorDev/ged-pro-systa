'use client';

import { useState } from 'react';
import { useEnviarParaAvaliacao } from '@/hooks/use-avaliacao';
import { CampoDeTexto } from '@/components/gestao-documental/campo-de-texto';
import { Dialog } from '@/components/ui/dialog';

interface Props {
  readonly documento: { readonly id: string; readonly nome: string };
  readonly onClose: () => void;
}

/** Leva um Documento com a Validade vencida à Avaliação, com o motivo (GED). */
export function EnviarParaAvaliacaoDialog({ documento, onClose }: Props) {
  const enviar = useEnviarParaAvaliacao();
  const [motivo, setMotivo] = useState('');
  const informado = motivo.trim();

  return (
    <Dialog
      title="Enviar para avaliação?"
      description={
        <p>
          <span className="font-medium text-foreground">&quot;{documento.nome}&quot;</span> aparece em
          Avaliação para alguém decidir se ele fica como está. A Validade vencida não antecipa a
          Eliminação: valem os prazos de guarda.
        </p>
      }
      onClose={onClose}
      onSubmit={() => enviar.mutate({ documentId: documento.id, motivo: informado }, { onSuccess: onClose })}
      submitLabel="Enviar para avaliação"
      pendingLabel="Enviando…"
      submitDisabled={informado === ''}
      isPending={enviar.isPending}
      isDirty={motivo !== ''}
    >
      <CampoDeTexto label="Motivo" value={motivo} onChange={setMotivo} required placeholder="Ex.: não será renovado" />
    </Dialog>
  );
}
