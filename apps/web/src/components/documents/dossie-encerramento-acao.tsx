'use client';

import { useState } from 'react';
import type { DossieDto } from '@/types';
import { useEncerrarDossie, useReabrirDossie } from '@/hooks/use-dossies';
import { useModoUso } from '@/hooks/use-modo-uso';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ReabrirDialog } from './reabrir-dialog';

interface Props {
  readonly dossie: Pick<DossieDto, 'id' | 'nome' | 'status'>;
  readonly className: string;
}

// Botão Encerrar (Dossiê aberto) ou Reabrir (encerrado), com a confirmação de cada ato.
export function DossieEncerramentoAcao({ dossie, className }: Props) {
  const encerrar = useEncerrarDossie();
  const reabrir = useReabrirDossie();
  const [aberto, setAberto] = useState(false);
  const { isRed } = useModoUso();
  const encerrado = dossie.status === 'ENCERRADO';
  // No RED não há prazos nem Fases: o efeito visível é a Situação dos documentos.
  const efeitoEncerrar = isRed
    ? 'Os documentos dele passam a aparecer como Arquivados.'
    : 'A data de hoje passa a contar os prazos dos documentos e eles ficam presos à versão vigente da Temporalidade.';
  const efeitoReabrir = isRed
    ? 'Os documentos dele voltam a aparecer como Ativos.'
    : 'A contagem dos prazos é cancelada. Só é possível com todos os documentos na Fase Corrente.';

  return (
    <>
      <button type="button" onClick={() => setAberto(true)} className={className}>
        {encerrado ? 'Reabrir' : 'Encerrar'}
      </button>
      {aberto && !encerrado && (
        <ConfirmDialog
          title="Encerrar dossiê?"
          description={`O dossiê "${dossie.nome}" será encerrado. ${efeitoEncerrar}`}
          confirmLabel="Encerrar"
          pendingLabel="Encerrando…"
          isPending={encerrar.isPending}
          onConfirm={() => encerrar.mutate(dossie.id, { onSettled: () => setAberto(false) })}
          onCancel={() => setAberto(false)}
        />
      )}
      {aberto && encerrado && (
        <ReabrirDialog
          title="Reabrir dossiê?"
          description={`O dossiê "${dossie.nome}" volta a ficar aberto. ${efeitoReabrir}`}
          isPending={reabrir.isPending}
          onConfirm={(motivo) =>
            reabrir.mutate({ id: dossie.id, motivo }, { onSuccess: () => setAberto(false) })
          }
          onCancel={() => setAberto(false)}
        />
      )}
    </>
  );
}
