'use client';

import { useState } from 'react';
import type { ListagemDto } from '@ged/types';
import { useAgirNaListagem } from '@/hooks/use-eliminacao';
import { Dialog } from '@/components/ui/dialog';
import { CampoDeTexto } from '../campo-de-texto';

interface Props {
  readonly listagem: ListagemDto;
  readonly onClose: () => void;
}

export function RecusarListagemDialog({ listagem, onClose }: Props) {
  const agir = useAgirNaListagem(listagem.id);
  const [motivo, setMotivo] = useState('');
  const informado = motivo.trim();
  return (
    <Dialog
      title="Recusar a Listagem?"
      description="Os itens saem dela, continuam no Acervo e podem entrar em outra Listagem. O motivo fica registrado."
      onClose={onClose}
      onSubmit={() => agir.mutate({ ato: 'recusar', corpo: { motivo: informado } }, { onSuccess: onClose })}
      submitLabel="Recusar Listagem"
      pendingLabel="Recusando…"
      submitDisabled={informado === ''}
      isPending={agir.isPending}
      isDirty={motivo !== ''}
    >
      <CampoDeTexto label="Motivo" value={motivo} onChange={setMotivo} required />
    </Dialog>
  );
}
