'use client';

import { useState } from 'react';
import type { DossieDto } from '@/types';
import { useEncerrarDossie, useReabrirDossie } from '@/hooks/use-dossies';
import { useModoUso } from '@/hooks/use-modo-uso';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ReabrirDialog } from './reabrir-dialog';

type DossieDoAto = Pick<DossieDto, 'id' | 'nome' | 'status'>;

/** Confirmação de encerrar (Dossiê aberto) ou reabrir (encerrado). */
export function DossieEncerramentoDialog({
  dossie,
  onClose,
}: {
  readonly dossie: DossieDoAto;
  readonly onClose: () => void;
}) {
  const encerrar = useEncerrarDossie();
  const reabrir = useReabrirDossie();
  const { isRed } = useModoUso();

  // No RED não há prazos nem Fases: o efeito visível é a Situação dos documentos.
  if (dossie.status === 'ENCERRADO') {
    const efeito = isRed
      ? 'Os documentos dele voltam a aparecer como Ativos.'
      : 'A contagem dos prazos é cancelada. Só é possível com todos os documentos na Fase Corrente.';
    return (
      <ReabrirDialog
        title="Reabrir dossiê?"
        description={`O dossiê "${dossie.nome}" volta a ficar aberto. ${efeito}`}
        isPending={reabrir.isPending}
        onConfirm={(motivo) => reabrir.mutate({ id: dossie.id, motivo }, { onSuccess: onClose })}
        onCancel={onClose}
      />
    );
  }

  const efeito = isRed
    ? 'Os documentos dele passam a aparecer como Arquivados.'
    : 'A data de hoje passa a contar os prazos dos documentos e eles ficam presos à versão vigente da Temporalidade.';
  return (
    <ConfirmDialog
      title="Encerrar dossiê?"
      description={`O dossiê "${dossie.nome}" será encerrado. ${efeito}`}
      confirmLabel="Encerrar"
      pendingLabel="Encerrando…"
      isPending={encerrar.isPending}
      onConfirm={() => encerrar.mutate(dossie.id, { onSuccess: onClose })}
      onCancel={onClose}
    />
  );
}

interface Props {
  readonly dossie: DossieDoAto;
  readonly className: string;
}

/** Botão Encerrar ou Reabrir, com a confirmação de cada ato. */
export function DossieEncerramentoAcao({ dossie, className }: Props) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} className={className}>
        {dossie.status === 'ENCERRADO' ? 'Reabrir' : 'Encerrar'}
      </button>
      {aberto && <DossieEncerramentoDialog dossie={dossie} onClose={() => setAberto(false)} />}
    </>
  );
}
