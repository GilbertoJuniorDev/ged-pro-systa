'use client';

import type { ReactNode } from 'react';
import { STATUS_LISTAGEM, type ListagemDto } from '@ged/types';
import { useListagem } from '@/hooks/use-eliminacao';
import { naoExiste } from '@/lib/nao-existe';
import { quantos } from '@/lib/quantos';
import { AcoesDaListagem } from '@/components/gestao-documental/eliminacao/acoes-da-listagem';
import { AvisosDaListagem } from '@/components/gestao-documental/eliminacao/avisos-da-listagem';
import { EtapasDaListagem } from '@/components/gestao-documental/eliminacao/etapas-da-listagem';
import { ItensDaListagem } from '@/components/gestao-documental/eliminacao/itens-da-listagem';
import { PdfsDaListagem } from '@/components/gestao-documental/eliminacao/pdfs-da-listagem';
import { StatusDaListagem } from '@/components/gestao-documental/eliminacao/status-da-listagem';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';

const Tela = ({ children }: { readonly children: ReactNode }) => (
  <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">{children}</main>
);

/** Uma Listagem de eliminação: em que etapa está, o que ela relaciona e o que a pessoa pode fazer. */
export function ListagemPageClient({ id }: { readonly id: string }) {
  const { data: listagem, error } = useListagem(id);
  const inexistente = naoExiste(error);

  if (inexistente || (error && !listagem)) {
    return (
      <Tela>
        <EmptyState
          title={inexistente ? 'Listagem não encontrada.' : 'Erro ao carregar a Listagem.'}
          suggestions={inexistente ? ['Ela não existe, ou você não tem acesso ao departamento dela.'] : undefined}
        />
      </Tela>
    );
  }
  if (!listagem) {
    return (
      <Tela>
        <div aria-busy="true" className="space-y-6">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      </Tela>
    );
  }
  return (
    <Tela>
      <Detalhe listagem={listagem} />
    </Tela>
  );
}

function emAndamentoOuExecutada(
  listagem: ListagemDto,
): listagem is ListagemDto & { readonly status: Exclude<ListagemDto['status'], 'RECUSADA' | 'CANCELADA'> } {
  return listagem.status !== STATUS_LISTAGEM.RECUSADA && listagem.status !== STATUS_LISTAGEM.CANCELADA;
}

function Detalhe({ listagem }: { readonly listagem: ListagemDto }) {
  return (
    <>
      <Breadcrumb
        items={[{ label: 'Eliminação', href: '/documents/eliminacao' }, { label: `Listagem ${listagem.numero}` }]}
      />
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <h2 className="text-2xl font-bold text-foreground tabular-nums">{`Listagem de eliminação nº ${listagem.numero}`}</h2>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <StatusDaListagem status={listagem.status} />
            {`${quantos(listagem.itens.length, 'item', 'itens')} · ${quantos(listagem.documentos, 'documento', 'documentos')}`}
          </p>
        </div>
        <PdfsDaListagem listagem={listagem} />
      </div>
      {emAndamentoOuExecutada(listagem) && <EtapasDaListagem listagem={listagem} />}
      <AvisosDaListagem listagem={listagem} />
      <div className="mb-6 empty:hidden">
        <AcoesDaListagem listagem={listagem} />
      </div>
      <ItensDaListagem itens={listagem.itens} />
    </>
  );
}
