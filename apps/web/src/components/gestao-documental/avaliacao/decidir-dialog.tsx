'use client';

import { useState } from 'react';
import { DECISAO_AVALIACAO, DESTINACAO_FINAL, type DecisaoAvaliacao, type ItemGestaoDto } from '@ged/types';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { useAvaliar } from '@/hooks/use-avaliacao';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog } from '@/components/ui/dialog';
import { ERROR_CLASS } from '@/components/ui/form-styles';
import { CampoDeTexto } from '../campo-de-texto';
import { MOTIVO_DO_IMPEDIMENTO, refDoItem, resumoDaSelecao } from '../itens';
import { DecisaoField } from './decisao-field';

interface Props {
  readonly itens: readonly ItemGestaoDto[];
  readonly onDecidido: () => void;
  readonly onClose: () => void;
}

const DESTINACAO_DA_DECISAO = {
  [DECISAO_AVALIACAO.ELIMINAR]: DESTINACAO_FINAL.ELIMINACAO,
  [DECISAO_AVALIACAO.PERMANENTE]: DESTINACAO_FINAL.GUARDA_PERMANENTE,
  [DECISAO_AVALIACAO.PRORROGAR]: null,
} as const;

function motivoParaNaoEliminar(itens: readonly ItemGestaoDto[]): string | undefined {
  if (itens.some(({ regra }) => regra?.destinacaoPrevista !== DESTINACAO_FINAL.ELIMINACAO)) {
    return itens.length === 1
      ? 'A Destinação deste item é prevista para Guarda permanente.'
      : 'Há na seleção item com a Destinação prevista para Guarda permanente.';
  }
  return itens.some(({ impedimento }) => impedimento === 'GUARDA_ITENS_SEM_ACESSO')
    ? MOTIVO_DO_IMPEDIMENTO.GUARDA_ITENS_SEM_ACESSO
    : undefined;
}

/** Decide a Destinação de um ou mais itens: confirmar a prevista, guardar para sempre ou prorrogar. */
export function DecidirDialog({ itens, onDecidido, onClose }: Props) {
  const avaliar = useAvaliar();
  const [decisao, setDecisao] = useState<DecisaoAvaliacao | null>(null);
  const [justificativa, setJustificativa] = useState('');
  const [ate, setAte] = useState('');

  const prorroga = decisao === DECISAO_AVALIACAO.PRORROGAR;
  // Prorrogar nunca é o previsto: sempre se justifica.
  const exigeJustificativa =
    decisao !== null && itens.some(({ regra }) => regra?.destinacaoPrevista !== DESTINACAO_DA_DECISAO[decisao]);
  const dataPassada = ate !== '' && ate <= hojeNoFusoDaInstancia();
  const texto = justificativa.trim();
  const falta =
    decisao === null || (exigeJustificativa && texto === '') || (prorroga && (ate === '' || dataPassada));

  function registrar(): void {
    if (decisao === null) return;
    avaliar.mutate(
      {
        itens: itens.map(refDoItem),
        decisao,
        ...(texto !== '' && { justificativa: texto }),
        ...(prorroga && { prorrogadoAte: ate }),
      },
      {
        onSuccess: () => {
          onDecidido();
          onClose();
        },
      },
    );
  }

  return (
    <Dialog
      title="Decidir a destinação"
      description={`Selecionado: ${resumoDaSelecao(itens)}`}
      onClose={onClose}
      onSubmit={registrar}
      submitLabel="Registrar decisão"
      pendingLabel="Registrando…"
      submitDisabled={falta}
      isPending={avaliar.isPending}
      isDirty={decisao !== null || justificativa !== '' || ate !== ''}
    >
      <DecisaoField value={decisao} onChange={setDecisao} motivoParaNaoEliminar={motivoParaNaoEliminar(itens)} />
      {prorroga && (
        <div>
          <label htmlFor="prorrogar-ate" className="mb-1.5 block text-sm font-medium text-foreground">
            Prorrogar até
          </label>
          <DatePicker id="prorrogar-ate" value={ate} onChange={setAte} error={dataPassada} />
          {dataPassada && (
            <p role="alert" className={ERROR_CLASS}>
              Escolha uma data depois de hoje.
            </p>
          )}
        </div>
      )}
      {decisao !== null && (
        <CampoDeTexto
          label="Justificativa"
          value={justificativa}
          onChange={setJustificativa}
          required={exigeJustificativa}
          hint={exigeJustificativa ? 'Obrigatória: a decisão é diferente da Destinação prevista.' : undefined}
          placeholder="Ex.: ação judicial em curso"
        />
      )}
    </Dialog>
  );
}
