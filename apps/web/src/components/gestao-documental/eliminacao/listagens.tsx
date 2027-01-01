'use client';

import { useState } from 'react';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useListagens } from '@/hooks/use-eliminacao';
import { ListTable } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import { quantos } from '@/lib/quantos';
import { QuemEQuando } from '../avaliacao/decisao-registrada';
import { StatusDaListagem } from './status-da-listagem';

const LIMIT = 10;
const TITULO = 'Listagens de eliminação';

/** As Listagens do Departamento ativo, em andamento e encerradas. */
export function Listagens() {
  const { departmentId } = useActiveDepartment();
  const [page, setPage] = useState(1);
  const { data, isError } = useListagens({ departamentoId: departmentId, page, limit: LIMIT });

  return (
    <section aria-label={TITULO}>
      <h3 className="mb-3 text-lg font-semibold text-foreground">{TITULO}</h3>
      <ListTable
        label={TITULO}
        columns={[
          { header: 'Listagem', cell: ({ numero }) => `Nº ${numero}`, className: 'tabular-nums' },
          { header: 'Etapa', cell: ({ status }) => <StatusDaListagem status={status} /> },
          { header: 'Itens', cell: ({ itens }) => quantos(itens, 'item', 'itens'), className: 'tabular-nums' },
          {
            header: 'Documentos',
            cell: ({ documentos }) => quantos(documentos, 'documento', 'documentos'),
            className: 'tabular-nums',
          },
          {
            header: 'Montada por',
            cell: ({ montadaPorNome, montadaEm }) => <QuemEQuando nome={montadaPorNome} instante={montadaEm} />,
          },
        ]}
        rows={data?.data}
        rowKey={({ id }) => id}
        rowLabel={({ numero }) => `Listagem ${numero}`}
        rowHref={({ id }) => `/documents/eliminacao/${id}`}
        error={isError && 'Erro ao carregar as Listagens.'}
        empty={{ title: 'Nenhuma Listagem de eliminação neste departamento.' }}
      />
      {data && (
        <Pagination
          total={data.total}
          page={page}
          limit={LIMIT}
          onPageChange={setPage}
          itemLabel={['Listagem', 'Listagens']}
        />
      )}
    </section>
  );
}
