'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useItensParaEliminar, useMontarListagem } from '@/hooks/use-eliminacao';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListTable } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import { COLUNA_DECISAO, COLUNAS_DA_REGRA } from '../avaliacao/colunas-da-avaliacao';
import { BarraDeSelecao } from '../barra-de-selecao';
import { COLUNA_ITEM, enderecoDoItem } from '../item-da-gestao';
import { chaveDoItem, motivoDoImpedimento, refDoItem, resumoDaSelecao } from '../itens';
import { useSelecaoDeItens } from '../use-selecao-de-itens';

const LIMIT = 20;
const TITULO = 'Itens avaliados para Eliminação';

/** Escolhe, entre os itens avaliados para Eliminação, os que formam uma nova Listagem. */
export function MontarListagem() {
  const router = useRouter();
  const { departmentId } = useActiveDepartment();
  const [page, setPage] = useState(1);
  const [confirmando, setConfirmando] = useState(false);
  const { data, isError } = useItensParaEliminar({ departamentoId: departmentId, page, limit: LIMIT });
  const selecao = useSelecaoDeItens(data?.data);
  const montar = useMontarListagem();

  function confirmar(): void {
    if (!departmentId) return;
    montar.mutate(
      { departamentoId: departmentId, itens: selecao.itens.map(refDoItem) },
      {
        onSuccess: ({ id }) => {
          setConfirmando(false);
          selecao.limpar();
          router.push(`/documents/eliminacao/${id}`);
        },
      },
    );
  }

  return (
    <section aria-label={TITULO}>
      <h3 className="mb-3 text-lg font-semibold text-foreground">{TITULO}</h3>
      <BarraDeSelecao
        label="Montar uma Listagem"
        itens={selecao.itens}
        instrucao="Selecione os itens que vão entrar na Listagem."
        acao="Montar Listagem"
        onAgir={() => setConfirmando(true)}
        onLimpar={selecao.limpar}
      />
      <ListTable
        label={TITULO}
        columns={[COLUNA_ITEM, ...COLUNAS_DA_REGRA, COLUNA_DECISAO]}
        rows={data?.data}
        rowKey={chaveDoItem}
        rowLabel={({ nome }) => nome}
        rowHref={enderecoDoItem}
        error={isError && 'Erro ao carregar os itens avaliados.'}
        empty={{ title: 'Nenhum item avaliado para Eliminação à espera de uma Listagem.' }}
        selection={{
          selected: selecao.chaves,
          onChange: selecao.selecionar,
          allLabel: 'Selecionar todos os itens da página',
          disabledReason: motivoDoImpedimento,
        }}
      />
      {data && (
        <Pagination total={data.total} page={page} limit={LIMIT} onPageChange={setPage} itemLabel={['item', 'itens']} />
      )}
      {confirmando && (
        <ConfirmDialog
          title="Montar a Listagem de eliminação?"
          description={`${resumoDaSelecao(selecao.itens)}. Nada é apagado agora: outra pessoa precisa aprovar. Enquanto a Listagem estiver em andamento, estes itens não podem ser editados nem movidos.`}
          confirmLabel="Montar Listagem"
          pendingLabel="Montando…"
          isPending={montar.isPending}
          onConfirm={confirmar}
          onCancel={() => setConfirmando(false)}
        />
      )}
    </section>
  );
}
