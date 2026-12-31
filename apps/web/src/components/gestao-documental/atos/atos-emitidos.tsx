'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { dataHoraNoFusoDaInstancia } from '@ged/utils';
import type { TipoAto } from '@ged/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useAtos } from '@/hooks/use-atos';
import { useBaixarPdf } from '@/hooks/use-baixar-pdf';
import { ListTable } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import { quantos } from '@/lib/quantos';
import { pdfDoAto, TEXTOS_DO_ATO } from './textos-do-ato';

const LIMIT = 10;

/** As guias ou os termos já emitidos no Departamento ativo, do mais novo ao mais antigo. */
export function AtosEmitidos({ tipo }: { readonly tipo: TipoAto }) {
  const { departmentId } = useActiveDepartment();
  const [page, setPage] = useState(1);
  const { data, isError } = useAtos({ tipo, departamentoId: departmentId, page, limit: LIMIT });
  const baixar = useBaixarPdf();
  const textos = TEXTOS_DO_ATO[tipo];

  return (
    <section aria-label={textos.emitidos} className="mt-10">
      <h3 className="mb-3 text-lg font-semibold text-foreground">{textos.emitidos}</h3>
      <ListTable
        label={textos.emitidos}
        columns={[
          { header: 'Número', cell: ({ numero }) => numero, className: 'tabular-nums' },
          { header: 'Itens', cell: ({ itens }) => quantos(itens, 'item', 'itens'), className: 'tabular-nums' },
          {
            header: 'Documentos',
            cell: ({ documentos }) => quantos(documentos, 'documento', 'documentos'),
            className: 'tabular-nums',
          },
          { header: 'Registrado por', cell: ({ registradoPorNome }) => registradoPorNome ?? 'Usuário removido' },
          {
            header: 'Registrado em',
            cell: ({ registradoEm }) => dataHoraNoFusoDaInstancia(new Date(registradoEm)),
            className: 'tabular-nums',
          },
        ]}
        rows={data?.data}
        rowKey={({ id }) => id}
        rowLabel={({ numero }) => numero}
        error={isError && 'Erro ao carregar o que já foi emitido.'}
        empty={{ title: textos.nenhumEmitido }}
        actions={(ato) => [{ label: textos.baixar, icon: Download, onSelect: () => baixar.mutate(pdfDoAto(ato)) }]}
      />
      {data && (
        <Pagination
          total={data.total}
          page={page}
          limit={LIMIT}
          onPageChange={setPage}
          itemLabel={['registro', 'registros']}
        />
      )}
    </section>
  );
}
