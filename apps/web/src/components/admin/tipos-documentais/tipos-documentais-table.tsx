'use client';

import { CircleCheck, CircleOff, Pencil, Tags, Trash2 } from 'lucide-react';
import type { TipoDocumentalDto } from '@/types';
import { ListTable } from '@/components/ui/list-table';
import { AtivoBadge } from '../ativo-badge';

interface Props {
  readonly tipos: readonly TipoDocumentalDto[] | undefined;
  readonly isError: boolean;
  // Ativar/desativar em andamento: a ação fica bloqueada em todas as linhas.
  readonly alternandoStatus: boolean;
  readonly onEditar: (tipo: TipoDocumentalDto) => void;
  readonly onAlternarStatus: (tipo: TipoDocumentalDto) => void;
  readonly onExcluir: (tipo: TipoDocumentalDto) => void;
}

/** Tabela dos Tipos documentais com as ações de cada linha. */
export function TiposDocumentaisTable({
  tipos,
  isError,
  alternandoStatus,
  onEditar,
  onAlternarStatus,
  onExcluir,
}: Props) {
  return (
    <ListTable
      label="Tipos documentais"
      columns={[
        { header: 'Nome', cell: (tipo) => tipo.nome },
        { header: 'Descrição', cell: (tipo) => tipo.descricao ?? '—' },
        { header: 'Status', cell: (tipo) => <AtivoBadge isActive={tipo.isActive} /> },
      ]}
      rows={tipos}
      rowKey={(tipo) => tipo.id}
      rowLabel={(tipo) => tipo.nome}
      error={isError && 'Erro ao carregar os Tipos documentais.'}
      empty={{
        icon: <Tags className="size-8" strokeWidth={1.5} aria-hidden="true" />,
        title: 'Nenhum Tipo documental cadastrado.',
        suggestions: ['Cadastre os tipos para que possam ser escolhidos ao Protocolar.'],
      }}
      actions={(tipo) => [
        { label: 'Editar', icon: Pencil, onSelect: () => onEditar(tipo) },
        {
          label: tipo.isActive ? 'Desativar' : 'Ativar',
          icon: tipo.isActive ? CircleOff : CircleCheck,
          disabledReason: alternandoStatus ? 'Alteração em andamento…' : undefined,
          onSelect: () => onAlternarStatus(tipo),
        },
        { label: 'Excluir', icon: Trash2, tone: 'danger', onSelect: () => onExcluir(tipo) },
      ]}
    />
  );
}
