'use client';

import { useState } from 'react';
import { FileStack } from 'lucide-react';
import type { DocumentDto } from '@/types';
import { useDocuments } from '@/hooks/use-documents';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { usePermissions } from '@/hooks/use-permissions';
import { rotuloClasseDoDocumento } from '@/lib/classes';
import { formatarDataCivil } from '@/lib/utils';
import type { MenuAction } from '@/components/ui/action-menu';
import { Checkbox } from '@/components/ui/checkbox';
import { FilterBar } from '@/components/ui/filter-bar';
import { ListTable } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import { StatFilters } from '@/components/ui/stat-filters';
import { ClasseFilter } from './classe-filter';
import { ClassificarDialog, type ItemSemClasse } from './classificar-dialog';
import { SituacaoTransferencia, situacaoTransferencia } from './situacao-transferencia';
import { TransferirDialog } from './transferir-dialog';

const PAGE_LIMIT = 20;

type Janela =
  | { readonly tipo: 'transferir'; readonly documento: DocumentDto }
  | { readonly tipo: 'classificar'; readonly item: ItemSemClasse };

/** Quem recebe a Classe: o Dossiê ou, avulso, o próprio Documento. Nulo se o Dossiê não é visível. */
function itemAClassificar(documento: DocumentDto): ItemSemClasse | null {
  const { id, nome, departamentoId, dossieId, dossie } = documento;
  if (dossieId === null) return { tipo: 'documento', id, nome, departamentoId };
  return dossie ? { tipo: 'dossie', id: dossie.id, nome: dossie.nome, departamentoId } : null;
}

/** Documentos em Fase Corrente do Departamento ativo, e quais já podem ser transferidos (GED). */
export function TransferenciaList() {
  const { params, setParams, hrefFor } = useExplorerParams();
  const { departmentId } = useActiveDepartment();
  const { hasPermission } = usePermissions();
  const [janela, setJanela] = useState<Janela | null>(null);
  const soAptos = params.aptos === '1';

  const filtros = {
    fase: 'CORRENTE',
    departamentoId: departmentId,
    classeId: params.classe || undefined,
  } as const;
  const { data, isError } = useDocuments({
    ...filtros,
    aptoTransferencia: soAptos || undefined,
    page: params.page,
    limit: PAGE_LIMIT,
  });
  // Totais da API, das listas inteiras: o de aptos é o mesmo número do Dashboard.
  const emCorrente = useDocuments({ ...filtros, limit: 1 });
  const aptos = useDocuments({ ...filtros, aptoTransferencia: true, limit: 1 });

  const temFiltro = soAptos || params.classe !== '';
  const filtrar = (patch: Parameters<typeof setParams>[0]) => setParams({ ...patch, page: undefined });
  const fechar = () => setJanela(null);

  function acoes(documento: DocumentDto): (MenuAction | false)[] {
    if (documento.podeAlterar !== true) return [];
    const situacao = situacaoTransferencia(documento);
    const item = situacao === 'SEM_CLASSE' ? itemAClassificar(documento) : null;
    return [
      item !== null &&
        hasPermission('DOCUMENTS_CLASSIFY') && {
          label: item.tipo === 'dossie' ? 'Classificar dossiê' : 'Classificar',
          onSelect: () => setJanela({ tipo: 'classificar', item }),
        },
      (situacao === 'APTO' || situacao === 'AGUARDANDO') &&
        hasPermission('DOCUMENTS_EDIT') && {
          label: 'Transferir',
          onSelect: () => setJanela({ tipo: 'transferir', documento }),
        },
    ];
  }

  return (
    <>
      <StatFilters
        label="Indicadores de transferência"
        isError={emCorrente.isError || aptos.isError}
        note={params.classe !== '' && 'Os totais contam só a Classe escolhida.'}
        items={[
          {
            label: 'Em Fase Corrente',
            value: emCorrente.data?.total,
            hint: 'Com e sem Classe',
            href: hrefFor({ aptos: undefined, page: undefined }),
            isActive: !soAptos,
          },
          {
            label: 'Aptos',
            value: aptos.data?.total,
            hint: 'Prazo da Fase Corrente cumprido',
            tone: 'success',
            href: hrefFor({ aptos: soAptos ? undefined : '1', page: undefined }),
            isActive: soAptos,
          },
        ]}
      />

      <FilterBar isActive={temFiltro} onClear={() => filtrar({ classe: undefined, aptos: undefined })}>
        <ClasseFilter value={params.classe} onChange={(classe) => filtrar({ classe })} />
        <label className="group flex min-h-11 cursor-pointer items-center gap-2 select-none">
          <Checkbox checked={soAptos} onChange={(e) => filtrar({ aptos: e.target.checked ? '1' : undefined })} />
          <span className="text-sm text-foreground">Mostrar apenas aptos</span>
        </label>
      </FilterBar>

      <ListTable
        label="Documentos em Fase Corrente"
        columns={[
          {
            header: 'Nome',
            cell: (doc) => doc.nome,
            note: (doc) => (
              <span className="text-xs text-muted-foreground tabular-nums">{doc.numeroProtocolo}</span>
            ),
          },
          { header: 'Classe', cell: rotuloClasseDoDocumento },
          {
            header: 'Em Corrente desde',
            cell: (doc) => (doc.faseDesde ? formatarDataCivil(doc.faseDesde) : '—'),
            className: 'tabular-nums',
          },
          {
            header: 'Vencimento',
            cell: (doc) => (doc.vencimentoCorrente ? formatarDataCivil(doc.vencimentoCorrente) : '—'),
            className: 'tabular-nums',
          },
          {
            header: 'Situação',
            cell: (doc) => <SituacaoTransferencia documento={doc} />,
            note: (doc) =>
              situacaoTransferencia(doc) === 'SEM_TEMPORALIDADE' && (
                <span className="text-xs text-muted-foreground">
                  A Classe não tem Temporalidade: sem prazo, não pode ser transferido.
                </span>
              ),
          },
        ]}
        rows={data?.data}
        rowKey={(doc) => doc.id}
        rowLabel={(doc) => doc.nome}
        error={isError && 'Erro ao carregar documentos.'}
        empty={{
          icon: <FileStack className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: temFiltro
            ? 'Nenhum documento encontrado com os filtros atuais.'
            : 'Nenhum documento na Fase Corrente.',
        }}
        isHighlighted={(doc) => doc.classe === null}
        actions={acoes}
      />
      {data && (
        <Pagination
          total={data.total}
          page={params.page}
          limit={PAGE_LIMIT}
          onPageChange={(page) => setParams({ page })}
          itemLabel={['documento', 'documentos']}
        />
      )}

      {janela?.tipo === 'transferir' && (
        <TransferirDialog documento={janela.documento} onClose={fechar} />
      )}
      {janela?.tipo === 'classificar' && <ClassificarDialog item={janela.item} onClose={fechar} />}
    </>
  );
}
