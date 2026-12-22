'use client';

import { Archive } from 'lucide-react';
import { useArquivos, useArquivosIndicadores } from '@/hooks/use-arquivos';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { FilterBar, FilterSelect } from '@/components/ui/filter-bar';
import { ListTable } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import { ArquivoStatusBadge } from '../arquivo-status-badge';
import { LocalDoArquivo } from '../local-do-arquivo';
import { LocalFilter } from '../local-filter';
import { NivelAcessoBadge } from '../nivel-acesso-badge';
import { NivelAcessoFilter, niveisDoFiltro } from '../nivel-acesso-filter';
import { StatusFilter } from '../status-filter';
import { StatusIndicadores } from '../status-indicadores';
import { useArquivoAcoes } from './use-arquivo-acoes';

const PAGE_LIMIT = 20;
const ANOS = 6;

function opcoesDeAno(escolhido: string): { readonly value: string; readonly label: string }[] {
  const atual = new Date().getFullYear();
  const anos = Array.from({ length: ANOS }, (_, i) => String(atual - i));
  if (escolhido !== '' && !anos.includes(escolhido)) anos.push(escolhido);
  return anos.map((ano) => ({ value: ano, label: ano }));
}

/** Os Arquivos do Departamento ativo: a mesma lista no Acervo e na tela Arquivos. */
export function ArquivosList() {
  const { params, setParams, hrefFor } = useExplorerParams();
  const { departmentId } = useActiveDepartment();
  const { acoes, janela } = useArquivoAcoes();

  const filtros = {
    departamentoId: departmentId,
    enderecamentoId: params.local || undefined,
    status: params.status || undefined,
    ano: params.ano ? Number(params.ano) : undefined,
    nivelAcesso: niveisDoFiltro(params.conf),
    search: params.q || undefined,
  };
  const { data, isError } = useArquivos({ ...filtros, page: params.page, limit: PAGE_LIMIT });
  const indicadores = useArquivosIndicadores(filtros);

  const temFiltro = Boolean(params.status || params.ano || params.conf || params.local);
  const restringe = temFiltro || params.q !== '';
  const filtrar = (patch: Parameters<typeof setParams>[0]) => setParams({ ...patch, page: undefined });
  // Das duas telas se entra pelo Acervo, com os mesmos filtros para a volta pela trilha.
  const abrir = (arquivo: { readonly id: string }) =>
    hrefFor({ arquivo: arquivo.id, page: undefined }, '/documents');

  return (
    <>
      <StatusIndicadores
        itens="arquivos"
        comConfidenciais
        totais={indicadores.isPlaceholderData ? undefined : indicadores.data}
        isError={indicadores.isError}
        isFiltered={restringe}
      />

      <FilterBar
        isActive={temFiltro}
        onClear={() => filtrar({ status: undefined, ano: undefined, conf: undefined, local: undefined })}
      >
        <StatusFilter value={params.status} onChange={(v) => filtrar({ status: v })} />
        <NivelAcessoFilter value={params.conf} onChange={(v) => filtrar({ conf: v })} />
        <LocalFilter value={params.local} onChange={(v) => filtrar({ local: v })} />
        <FilterSelect
          label="Ano"
          allLabel="Todos os anos"
          value={params.ano}
          onChange={(v) => filtrar({ ano: v })}
          options={opcoesDeAno(params.ano)}
        />
      </FilterBar>

      <ListTable
        label="Arquivos"
        columns={[
          {
            header: 'Nome',
            cell: (a) => a.nome,
            note: (a) => <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{a.codigo}</span>,
          },
          { header: 'Departamento', cell: (a) => a.departamentoNome },
          {
            header: 'Localização',
            cell: (a) => <LocalDoArquivo arquivo={a} resumido />,
            className: 'md:max-w-56',
          },
          { header: 'Nível de acesso', cell: (a) => <NivelAcessoBadge nivel={a.nivelAcesso} /> },
          { header: 'Status', cell: (a) => <ArquivoStatusBadge status={a.status} /> },
          { header: 'Dossiês', cell: (a) => a.dossiesCount, align: 'right', className: 'tabular-nums' },
        ]}
        rows={data?.data}
        rowKey={(a) => a.id}
        rowLabel={(a) => a.nome}
        error={isError && 'Erro ao carregar arquivos.'}
        empty={{
          icon: <Archive className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: restringe ? 'Nenhum arquivo encontrado com os filtros atuais.' : 'Nenhum arquivo cadastrado.',
          suggestions: restringe
            ? ['Verifique a ortografia', 'Remova algum filtro']
            : ['Crie o primeiro arquivo para organizar a guarda dos documentos.'],
        }}
        rowHref={abrir}
        actions={(a) => acoes(a, abrir(a))}
      />

      {data && (
        <Pagination
          total={data.total}
          page={params.page}
          limit={PAGE_LIMIT}
          onPageChange={(p) => setParams({ page: p })}
          itemLabel={['arquivo', 'arquivos']}
        />
      )}
      {janela}
    </>
  );
}
