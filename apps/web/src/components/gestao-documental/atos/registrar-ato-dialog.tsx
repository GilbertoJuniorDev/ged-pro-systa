'use client';

import { useState } from 'react';
import { TIPO_ATO, type AtoDto, type ItemGestaoDto, type TipoAto } from '@ged/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useRegistrarAto } from '@/hooks/use-atos';
import { Dialog } from '@/components/ui/dialog';
import { InfoNote } from '@/components/ui/info-note';
import { CampoDeTexto } from '../campo-de-texto';
import { cumpriuOPrazo, refDoItem, resumoDaSelecao } from '../itens';
import { NovoLocalField } from './novo-local-field';
import { TEXTOS_DO_ATO } from './textos-do-ato';

interface Props {
  readonly tipo: TipoAto;
  readonly itens: readonly ItemGestaoDto[];
  readonly onRegistrado: (ato: AtoDto) => void;
  readonly onClose: () => void;
}

/** Confirma a Transferência ou o Recolhimento do lote, que é gravado inteiro ou não é gravado. */
export function RegistrarAtoDialog({ tipo, itens, onRegistrado, onClose }: Props) {
  const { departmentId } = useActiveDepartment();
  const registrar = useRegistrarAto();
  const [justificativa, setJustificativa] = useState('');
  const [novaLocalizacao, setNovaLocalizacao] = useState('');
  const textos = TEXTOS_DO_ATO[tipo];

  const antesDoPrazo = tipo === TIPO_ATO.TRANSFERENCIA ? itens.filter((item) => !cumpriuOPrazo(item)).length : 0;
  const texto = justificativa.trim();

  function confirmar(): void {
    if (!departmentId) return;
    registrar.mutate(
      {
        tipo,
        departamentoId: departmentId,
        itens: itens.map(refDoItem),
        ...(antesDoPrazo > 0 && { justificativa: texto }),
        ...(novaLocalizacao !== '' && { novaLocalizacao }),
      },
      {
        onSuccess: (ato) => {
          onRegistrado(ato);
          onClose();
        },
      },
    );
  }

  return (
    <Dialog
      title={textos.titulo}
      description={
        <>
          <p className="font-medium wrap-anywhere text-foreground">
            {itens.length === 1 ? itens[0]?.nome : resumoDaSelecao(itens)}
          </p>
          <p className="mt-2">{textos.efeito}</p>
        </>
      }
      onClose={onClose}
      onSubmit={confirmar}
      submitLabel={textos.confirmar}
      pendingLabel={textos.confirmando}
      submitDisabled={antesDoPrazo > 0 && texto === ''}
      isPending={registrar.isPending}
      isDirty={justificativa !== '' || novaLocalizacao !== ''}
    >
      {antesDoPrazo > 0 && (
        <>
          <InfoNote>
            <p>
              {`${antesDoPrazo} de ${itens.length} ${itens.length === 1 ? 'item' : 'itens'} ainda não ${antesDoPrazo === 1 ? 'cumpriu' : 'cumpriram'} o prazo da Fase Corrente. Transferir antes exige justificativa.`}
            </p>
          </InfoNote>
          <CampoDeTexto
            label="Justificativa"
            value={justificativa}
            onChange={setJustificativa}
            required
            placeholder="Ex.: falta de espaço na sala"
          />
        </>
      )}
      <NovoLocalField onChange={setNovaLocalizacao} />
    </Dialog>
  );
}
