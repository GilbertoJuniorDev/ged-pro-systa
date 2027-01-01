'use client';

import { ABA_AVALIACAO, type AbaAvaliacao } from '@ged/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useItensDaAvaliacao } from '@/hooks/use-avaliacao';
import { Tabs } from '@/components/ui/tabs';

const ROTA = '/documents/avaliacao';

/** As três filas da Avaliação, com o total de cada uma quando ele chega. */
export function AbasDaAvaliacao({ aba }: { readonly aba: AbaAvaliacao }) {
  const { departmentId } = useActiveDepartment();
  const filtro = { departamentoId: departmentId, page: 1, limit: 1 };
  const eliminacao = useItensDaAvaliacao({ ...filtro, aba: ABA_AVALIACAO.ELIMINACAO });
  const recolhimento = useItensDaAvaliacao({ ...filtro, aba: ABA_AVALIACAO.RECOLHIMENTO });
  const enviados = useItensDaAvaliacao({ ...filtro, aba: ABA_AVALIACAO.ENVIADOS });
  const comTotal = (nome: string, total: number | undefined) => (total === undefined ? nome : `${nome} (${total})`);

  return (
    <Tabs
      active={aba}
      className="mb-6 flex-wrap"
      items={[
        { value: ABA_AVALIACAO.ELIMINACAO, label: comTotal('Para eliminação', eliminacao.data?.total), href: ROTA },
        {
          value: ABA_AVALIACAO.RECOLHIMENTO,
          label: comTotal('Para recolhimento', recolhimento.data?.total),
          href: `${ROTA}?aba=recolhimento`,
        },
        {
          value: ABA_AVALIACAO.ENVIADOS,
          label: comTotal('Enviados para avaliação', enviados.data?.total),
          href: `${ROTA}?aba=enviados`,
        },
      ]}
    />
  );
}
