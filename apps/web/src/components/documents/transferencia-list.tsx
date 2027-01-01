'use client';

import { useState } from 'react';
import { TIPO_ATO, type ItemGestaoDto } from '@ged/types';
import { useDocuments } from '@/hooks/use-documents';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useItensDoAto } from '@/hooks/use-atos';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { usePermissions } from '@/hooks/use-permissions';
import { formatarDataCivil } from '@/lib/utils';
import { ItensDoAto } from '@/components/gestao-documental/atos/itens-do-ato';
import { rotuloDaClasse } from '@/components/gestao-documental/item-da-gestao';
import { motivoDoImpedimento } from '@/components/gestao-documental/itens';
import { Checkbox } from '@/components/ui/checkbox';
import { FilterBar } from '@/components/ui/filter-bar';
import { StatFilters } from '@/components/ui/stat-filters';
import { ClasseFilter } from './classe-filter';
import { ClassificarDialog, type ItemSemClasse } from './classificar-dialog';
import { SituacaoTransferencia, situacaoDoItem } from './situacao-transferencia';

const PAGE_LIMIT = 20;

function motivoSemTransferencia(item: ItemGestaoDto): string | undefined {
  if (item.pendencia === 'SEM_CLASSE') return 'Sem Classe, o item não tem prazo e não pode ser transferido.';
  if (item.pendencia === 'SEM_TEMPORALIDADE') {
    return 'A Classe não tem Temporalidade: sem prazo, não pode ser transferido.';
  }
  return motivoDoImpedimento(item);
}

/** O que está em Fase Corrente no Departamento ativo, por Dossiê ou Documento avulso (GED). */
export function TransferenciaList() {
  const { params, setParams, hrefFor } = useExplorerParams();
  const { departmentId } = useActiveDepartment();
  const podeClassificar = usePermissions().temNoDepartamento('CLASSIFICAR');
  const [aClassificar, setAClassificar] = useState<ItemSemClasse | null>(null);
  const soAptos = params.aptos === '1';
  const classeId = params.classe || undefined;

  const itens = useItensDoAto({
    tipo: TIPO_ATO.TRANSFERENCIA,
    departamentoId: departmentId,
    classeId,
    aptos: soAptos,
    page: params.page,
    limit: PAGE_LIMIT,
  });
  // Totais de documentos, da API e das listas inteiras: o de aptos é o mesmo número do Dashboard.
  const documentos = { fase: 'CORRENTE', departamentoId: departmentId, soDoDono: true, classeId, limit: 1 } as const;
  const emCorrente = useDocuments(documentos);
  const aptos = useDocuments({ ...documentos, aptoTransferencia: true });

  const temFiltro = soAptos || params.classe !== '';
  const filtrar = (patch: Parameters<typeof setParams>[0]) => setParams({ ...patch, page: undefined });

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
            hint: 'Documentos, com e sem Classe',
            href: hrefFor({ aptos: undefined, page: undefined }),
            isActive: !soAptos,
          },
          {
            label: 'Aptos',
            value: aptos.data?.total,
            hint: 'Documentos com o prazo cumprido',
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

      <ItensDoAto
        tipo={TIPO_ATO.TRANSFERENCIA}
        label="Itens em Fase Corrente"
        itens={itens}
        page={params.page}
        limit={PAGE_LIMIT}
        onPageChange={(page) => setParams({ page })}
        vazio={temFiltro ? 'Nenhum item encontrado com os filtros atuais.' : 'Nenhum item na Fase Corrente.'}
        motivoSemAto={motivoSemTransferencia}
        isHighlighted={({ pendencia }) => pendencia === 'SEM_CLASSE'}
        outrasAcoes={({ tipo, id, nome, pendencia }) => [
          pendencia === 'SEM_CLASSE' &&
            podeClassificar && {
              label: tipo === 'DOSSIE' ? 'Classificar dossiê' : 'Classificar',
              onSelect: () =>
                setAClassificar({
                  tipo: tipo === 'DOSSIE' ? 'dossie' : 'documento',
                  id,
                  nome,
                  departamentoId: departmentId ?? null,
                }),
            },
        ]}
        colunas={[
          { header: 'Classe', cell: (item) => (item.pendencia === 'SEM_CLASSE' ? 'Não classificado' : rotuloDaClasse(item)) },
          {
            header: 'Contagem desde',
            cell: ({ regra }) => (regra ? formatarDataCivil(regra.inicioContagem) : '—'),
            className: 'tabular-nums',
          },
          {
            header: 'Apto em',
            cell: ({ regra }) => (regra ? formatarDataCivil(regra.cumpridoEm) : '—'),
            className: 'tabular-nums',
          },
          {
            header: 'Situação',
            cell: (item) => <SituacaoTransferencia situacao={situacaoDoItem(item)} />,
            note: ({ pendencia }) => {
              const aviso =
                (pendencia === 'CONTAGEM_NAO_INICIADA' && 'A contagem do prazo ainda não começou.') ||
                (pendencia === 'SEM_CLASSE' && !podeClassificar && 'Você não pode classificar este item.');
              return aviso && <span className="text-xs text-muted-foreground">{aviso}</span>;
            },
          },
        ]}
      />

      {aClassificar && <ClassificarDialog item={aClassificar} onClose={() => setAClassificar(null)} />}
    </>
  );
}
