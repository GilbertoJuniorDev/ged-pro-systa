'use client';

import { useState } from 'react';
import { FileStack } from 'lucide-react';
import type { AtoDto, ItemGestaoDto, PaginaDeItens, TipoAto } from '@ged/types';
import type { MenuAction } from '@/components/ui/action-menu';
import { ListTable, type ListColumn } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import { BarraDeSelecao } from '../barra-de-selecao';
import { DetalheDoItem, enderecoDoItem } from '../item-da-gestao';
import { chaveDoItem } from '../itens';
import { useSelecaoDeItens } from '../use-selecao-de-itens';
import { AtoRegistrado } from './ato-registrado';
import { AtosEmitidos } from './atos-emitidos';
import { RegistrarAtoDialog } from './registrar-ato-dialog';
import { TEXTOS_DO_ATO } from './textos-do-ato';

const COLUNA_ITEM: ListColumn<ItemGestaoDto> = {
  header: 'Item',
  cell: ({ nome }) => nome,
  note: (item) => <DetalheDoItem item={item} />,
};

interface Props {
  readonly tipo: TipoAto;
  /** Nome acessível da lista. */
  readonly label: string;
  readonly itens: { readonly data: PaginaDeItens | undefined; readonly isError: boolean };
  readonly page: number;
  readonly limit: number;
  readonly onPageChange: (page: number) => void;
  /** Depois do nome do item. */
  readonly colunas: readonly ListColumn<ItemGestaoDto>[];
  readonly vazio: string;
  /** Por que o item não entra no lote. */
  readonly motivoSemAto: (item: ItemGestaoDto) => string | undefined;
  /** O que mais se faz com um item, como classificar o que não tem Classe. */
  readonly outrasAcoes?: (item: ItemGestaoDto) => readonly (MenuAction | false)[];
  readonly isHighlighted?: (item: ItemGestaoDto) => boolean;
}

/** O corpo de Transferências e de Recolhimento: a lista, o lote, o PDF do ato e o que já foi emitido. */
export function ItensDoAto({
  tipo,
  label,
  itens: { data, isError },
  page,
  limit,
  onPageChange,
  colunas,
  vazio,
  motivoSemAto,
  outrasAcoes = () => [],
  isHighlighted,
}: Props) {
  const selecao = useSelecaoDeItens(data?.data);
  const [lote, setLote] = useState<readonly ItemGestaoDto[] | null>(null);
  const [registrado, setRegistrado] = useState<AtoDto | null>(null);
  const textos = TEXTOS_DO_ATO[tipo];

  return (
    <>
      {registrado && <AtoRegistrado ato={registrado} />}
      <BarraDeSelecao
        label={textos.agir}
        itens={selecao.itens}
        instrucao={textos.instrucao}
        acao={textos.agir}
        onAgir={() => setLote(selecao.itens)}
        onLimpar={selecao.limpar}
      />
      <ListTable
        label={label}
        columns={[COLUNA_ITEM, ...colunas]}
        rows={data?.data}
        rowKey={chaveDoItem}
        rowLabel={({ nome }) => nome}
        rowHref={enderecoDoItem}
        error={isError && 'Erro ao carregar os itens.'}
        empty={{ icon: <FileStack className="size-8" strokeWidth={1.5} aria-hidden="true" />, title: vazio }}
        isHighlighted={isHighlighted}
        selection={{
          selected: selecao.chaves,
          onChange: selecao.selecionar,
          allLabel: 'Selecionar todos os itens da página',
          disabledReason: motivoSemAto,
        }}
        actions={(item) => [
          ...outrasAcoes(item),
          motivoSemAto(item) === undefined && { label: textos.confirmar, onSelect: () => setLote([item]) },
        ]}
      />
      {data && (
        <Pagination
          total={data.total}
          page={page}
          limit={limit}
          onPageChange={onPageChange}
          itemLabel={['item', 'itens']}
        />
      )}
      <AtosEmitidos tipo={tipo} />

      {lote && (
        <RegistrarAtoDialog
          tipo={tipo}
          itens={lote}
          onRegistrado={(ato) => {
            selecao.limpar();
            setRegistrado(ato);
          }}
          onClose={() => setLote(null)}
        />
      )}
    </>
  );
}
