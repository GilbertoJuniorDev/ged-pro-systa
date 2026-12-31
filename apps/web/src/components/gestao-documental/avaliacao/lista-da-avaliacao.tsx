'use client';

import { useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { ABA_AVALIACAO, type AbaAvaliacao, type ItemGestaoDto } from '@ged/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useItensDaAvaliacao, useManterComoEsta } from '@/hooks/use-avaliacao';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListTable } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import { BarraDeSelecao } from '../barra-de-selecao';
import { enderecoDoItem } from '../item-da-gestao';
import { chaveDoItem, cumpriuOPrazo, motivoDoImpedimento } from '../itens';
import { useSelecaoDeItens } from '../use-selecao-de-itens';
import { COLUNA_DECISAO, COLUNA_ENVIO, COLUNA_ITEM_A_AVALIAR, COLUNAS_DA_REGRA } from './colunas-da-avaliacao';
import { DecidirDialog } from './decidir-dialog';

const LIMIT = 20;

const TITULO_VAZIO: Readonly<Record<AbaAvaliacao, string>> = {
  ELIMINACAO: 'Nenhum item cumpriu o prazo com Destinação prevista Eliminação.',
  RECOLHIMENTO: 'Nenhum item cumpriu o prazo com Destinação prevista Guarda permanente.',
  ENVIADOS: 'Nenhum documento enviado para avaliação.',
};

/** Por que não há decisão a tomar neste item. */
function motivoSemDecisao(item: ItemGestaoDto): string | undefined {
  if (!cumpriuOPrazo(item)) return 'O prazo de guarda ainda não foi cumprido: só pode ser mantido.';
  // Um Dossiê com itens fora do alcance só não pode ser eliminado: a janela o diz.
  return item.impedimento === 'GUARDA_ITENS_SEM_ACESSO' ? undefined : motivoDoImpedimento(item);
}

type Janela =
  | { readonly tipo: 'decidir'; readonly itens: readonly ItemGestaoDto[] }
  | { readonly tipo: 'manter'; readonly item: ItemGestaoDto };

/** Uma fila da Avaliação, com a regra de cada item e a decisão em lote. */
export function ListaDaAvaliacao({ aba }: { readonly aba: AbaAvaliacao }) {
  const { departmentId } = useActiveDepartment();
  const [page, setPage] = useState(1);
  const [janela, setJanela] = useState<Janela | null>(null);
  const { data, isError } = useItensDaAvaliacao({ departamentoId: departmentId, aba, page, limit: LIMIT });
  const selecao = useSelecaoDeItens(data?.data);
  const manter = useManterComoEsta();
  const saoEnviados = aba === ABA_AVALIACAO.ENVIADOS;
  const fechar = () => setJanela(null);

  return (
    <>
      <BarraDeSelecao
        label="Decidir em lote"
        itens={selecao.itens}
        instrucao="Selecione os itens para decidir a destinação deles."
        acao="Decidir"
        onAgir={() => setJanela({ tipo: 'decidir', itens: selecao.itens })}
        onLimpar={selecao.limpar}
      />
      <ListTable
        label="Itens para avaliar"
        columns={[COLUNA_ITEM_A_AVALIAR, saoEnviados && COLUNA_ENVIO, ...COLUNAS_DA_REGRA, COLUNA_DECISAO]}
        rows={data?.data}
        rowKey={chaveDoItem}
        rowLabel={({ nome }) => nome}
        rowHref={enderecoDoItem}
        error={isError && 'Erro ao carregar os itens da Avaliação.'}
        empty={{
          icon: <ClipboardCheck className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: TITULO_VAZIO[aba],
        }}
        selection={{
          selected: selecao.chaves,
          onChange: selecao.selecionar,
          allLabel: 'Selecionar todos os itens da página',
          disabledReason: motivoSemDecisao,
        }}
        actions={(item) => [
          motivoSemDecisao(item) === undefined && {
            label: item.avaliacao ? 'Trocar decisão' : 'Decidir',
            onSelect: () => setJanela({ tipo: 'decidir', itens: [item] }),
          },
          saoEnviados &&
            item.impedimento !== 'SEM_PERMISSAO' && {
              label: 'Manter como está',
              onSelect: () => setJanela({ tipo: 'manter', item }),
            },
        ]}
      />
      {data && (
        <Pagination total={data.total} page={page} limit={LIMIT} onPageChange={setPage} itemLabel={['item', 'itens']} />
      )}

      {janela?.tipo === 'decidir' && (
        <DecidirDialog itens={janela.itens} onDecidido={selecao.limpar} onClose={fechar} />
      )}
      {janela?.tipo === 'manter' && (
        <ConfirmDialog
          title="Manter o documento como está?"
          description={`"${janela.item.nome}" sai de Enviados para avaliação e continua no Acervo, com a mesma Validade e os mesmos prazos.`}
          confirmLabel="Manter como está"
          pendingLabel="Mantendo…"
          isPending={manter.isPending}
          onConfirm={() => manter.mutate(janela.item.id, { onSuccess: fechar })}
          onCancel={fechar}
        />
      )}
    </>
  );
}
