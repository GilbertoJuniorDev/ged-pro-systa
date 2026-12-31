'use client';

import { useId, useState } from 'react';
import type { ListagemDto } from '@ged/types';
import { useAgirNaListagem } from '@/hooks/use-eliminacao';
import { mensagemDeErro } from '@/lib/mensagem-de-erro';
import { quantos } from '@/lib/quantos';
import { Dialog } from '@/components/ui/dialog';
import { INPUT_CLASS } from '@/components/ui/form-styles';
import { chaveDoItem, refDoItem } from '../itens';
import { DescarteFields, type Descartes } from './descarte-fields';

interface Props {
  readonly listagem: ListagemDto;
  readonly onClose: () => void;
}

/** O último ato: apaga de vez, depois de a pessoa digitar o número e dizer o que se faz com o papel. */
export function ExecutarDialog({ listagem, onClose }: Props) {
  const id = useId();
  const agir = useAgirNaListagem(listagem.id);
  const [confirmacao, setConfirmacao] = useState('');
  const [descartes, setDescartes] = useState<Descartes>({});

  const fisicos = listagem.itens.filter(({ temSuporteFisico }) => temSuporteFisico);
  const comMetodo = fisicos.flatMap((item) => {
    const metodo = descartes[chaveDoItem(item)];
    return metodo ? [{ ...refDoItem(item), metodo }] : [];
  });
  const digitado = confirmacao.trim();
  const pronto = digitado === listagem.numero && comMetodo.length === fisicos.length;

  return (
    <Dialog
      title="Executar a Eliminação?"
      description={
        <p>
          {`${quantos(listagem.itens.length, 'item', 'itens')}, com ${quantos(listagem.documentos, 'documento', 'documentos')}, `}
          serão apagados do Acervo de vez, com os Conteúdos. A Eliminação{' '}
          <strong className="font-semibold text-foreground">não pode ser desfeita</strong>. Ficam guardados
          a Listagem e o Termo de Eliminação.
        </p>
      }
      tone="danger"
      onClose={onClose}
      onSubmit={() =>
        agir.mutate(
          { ato: 'executar', corpo: { confirmacao: digitado, descartes: comMetodo } },
          { onSuccess: onClose },
        )
      }
      submitLabel="Eliminar definitivamente"
      pendingLabel="Eliminando…"
      submitDisabled={!pronto}
      isPending={agir.isPending}
      isDirty={confirmacao !== '' || comMetodo.length > 0}
    >
      {fisicos.length > 0 && <DescarteFields itens={fisicos} value={descartes} onChange={setDescartes} />}
      <div>
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-foreground">
          {`Digite ${listagem.numero} para confirmar`}
        </label>
        <input
          id={id}
          value={confirmacao}
          onChange={(event) => setConfirmacao(event.target.value)}
          autoComplete="off"
          className={`${INPUT_CLASS} min-h-11 tabular-nums max-md:text-base`}
        />
      </div>
      {agir.isError && (
        <p role="alert" className="rounded-control border border-danger/40 px-4 py-3 text-sm wrap-anywhere text-foreground">
          <span className="font-semibold">A Eliminação não foi concluída.</span>{' '}
          {mensagemDeErro(agir.error, 'Tente de novo.')}
        </p>
      )}
    </Dialog>
  );
}
