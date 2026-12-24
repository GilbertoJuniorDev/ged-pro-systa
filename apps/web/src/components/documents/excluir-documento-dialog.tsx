'use client';

import { useState } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { useDeleteDocument } from '@/hooks/use-documents';
import { useSolicitarExclusao } from '@/hooks/use-exclusao-pendente';
import { useModoUso } from '@/hooks/use-modo-uso';

const MOTIVO_MAX = 500;

interface Props {
  readonly documento: { readonly id: string; readonly nome: string };
  readonly onClose: () => void;
  readonly onExcluido?: () => void;
}

const TEXTOS = {
  RED: {
    title: 'Excluir documento?',
    submitLabel: 'Excluir',
    pendingLabel: 'Excluindo…',
    placeholder: 'Ex.: documento duplicado',
  },
  GED: {
    title: 'Pedir exclusão do documento?',
    submitLabel: 'Pedir exclusão',
    pendingLabel: 'Enviando pedido…',
    placeholder: 'Ex.: protocolado em duplicidade',
  },
} as const;

// RED: exclusão direta — o Documento vai para a Lixeira, com motivo obrigatório.
// GED: pedido de exclusão, com motivo — só vai para a Lixeira se outro usuário aprovar.
export function ExcluirDocumentoDialog({ documento, onClose, onExcluido }: Props) {
  const { isGed } = useModoUso();
  const excluirDireto = useDeleteDocument();
  const solicitar = useSolicitarExclusao();
  const excluir = isGed ? solicitar : excluirDireto;
  const [motivo, setMotivo] = useState('');
  const motivoInformado = motivo.trim();
  const { placeholder, ...textos } = isGed ? TEXTOS.GED : TEXTOS.RED;

  // Se falhar, a janela continua aberta com o motivo digitado; o aviso traz o erro.
  function confirmar(): void {
    excluir.mutate(
      { id: documento.id, motivo: motivoInformado },
      {
        onSuccess: () => {
          onExcluido?.();
          onClose();
        },
      },
    );
  }

  return (
    <Dialog
      {...textos}
      tone="danger"
      onClose={onClose}
      onSubmit={confirmar}
      submitDisabled={motivoInformado === ''}
      isPending={excluir.isPending}
      isDirty={motivo !== ''}
      description={<EfeitoDaExclusao isGed={isGed} nome={documento.nome} />}
    >
      <div>
        <label className="mb-1.5 block text-sm font-medium text-foreground" htmlFor="motivo-exclusao">
          Motivo da exclusão
        </label>
        <textarea
          id="motivo-exclusao"
          value={motivo}
          onChange={(event) => setMotivo(event.target.value)}
          maxLength={MOTIVO_MAX}
          rows={3}
          required
          placeholder={placeholder}
          className="w-full resize-none rounded-control border border-border bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring md:text-sm"
        />
      </div>
    </Dialog>
  );
}

function EfeitoDaExclusao({ isGed, nome }: { readonly isGed: boolean; readonly nome: string }) {
  const documento = <span className="font-medium text-foreground">&quot;{nome}&quot;</span>;
  if (!isGed) {
    return (
      <p>
        {documento} vai para a Lixeira e pode ser restaurado em até 30 dias. Depois disso, o
        documento e o arquivo enviado são apagados de vez, e fica só o registro na auditoria.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p>Use só para documento protocolado por erro, como um duplicado ou um arquivo errado.</p>
      <p>
        {documento} continua no acervo, com exclusão pendente, até outro usuário autorizado aprovar
        ou recusar o pedido. Se for aprovado, vai para a Lixeira, pode ser restaurado em até 30 dias
        e depois é apagado de vez, junto com o arquivo enviado.
      </p>
    </div>
  );
}
