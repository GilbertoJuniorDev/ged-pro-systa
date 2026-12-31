'use client';

import { useId, useState } from 'react';
import { Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { ESCOPO, type EdicaoDePerfisDto, type Escopo, type PerfilDto } from '@ged/types';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListTable } from '@/components/ui/list-table';
import { useModoUso } from '@/hooks/use-modo-uso';
import { useRemoverPerfil } from '@/hooks/use-perfis';
import { quantos } from '@/lib/quantos';
import { motivoParaNaoEditar, motivoParaNaoRemover } from './editar-perfis';
import { MatrizDePerfis } from './matriz-de-perfis';
import { PerfilFormDialog } from './perfil-form-dialog';

interface Props {
  readonly escopo: Escopo;
  readonly explicacao: string;
  /** De todos os escopos; `undefined` enquanto carrega. */
  readonly perfis: readonly PerfilDto[] | undefined;
  readonly isError: boolean;
  /** `undefined` enquanto não se sabe o que a pessoa pode mudar: nada se oferece. */
  readonly edicao: EdicaoDePerfisDto | undefined;
}

/** Os perfis de um escopo, com o que se faz com cada um, e a matriz do que eles permitem. */
export function SecaoDePerfis({ escopo, explicacao, perfis: todos, isError, edicao }: Props) {
  const tituloId = useId();
  const { modoUso } = useModoUso();
  const remover = useRemoverPerfil();
  /** Um perfil, para editar; `'novo'`, para criar. */
  const [noFormulario, setNoFormulario] = useState<PerfilDto | 'novo' | null>(null);
  const [aRemover, setARemover] = useState<PerfilDto | null>(null);

  const tipo = escopo === ESCOPO.EMPRESA ? 'da empresa' : 'do departamento';
  const perfis = todos?.filter((perfil) => perfil.escopo === escopo);
  // Todo perfil do departamento tem Visualizar: quem não pode dá-la não cria nenhum.
  const podeCriar =
    edicao && (escopo === ESCOPO.EMPRESA || !edicao.permissoesQueFaltam.includes('VISUALIZAR'));

  return (
    <section aria-labelledby={tituloId}>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id={tituloId} className="text-lg font-bold text-foreground">
            Perfis {tipo}
          </h2>
          <p className="text-sm text-muted-foreground">{explicacao}</p>
          {podeCriar === false && (
            <p className="mt-1 text-sm text-foreground">
              Quem cria ou altera estes perfis precisa da permissão &quot;Acessar todos os departamentos&quot;.
            </p>
          )}
        </div>
        {podeCriar && (
          <button
            type="button"
            onClick={() => setNoFormulario('novo')}
            className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 self-start rounded-pill bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:self-auto"
          >
            <Plus className="size-4" aria-hidden="true" />
            Novo perfil {tipo}
          </button>
        )}
      </div>

      <ListTable
        label={`Perfis ${tipo}`}
        columns={[
          {
            header: 'Perfil',
            cell: ({ nome }) => nome,
            note: ({ descricao }) =>
              descricao && <p className="text-xs font-normal text-muted-foreground">{descricao}</p>,
          },
          {
            header: 'Quem tem',
            cell: ({ pessoas }) =>
              pessoas === 0 ? 'Ninguém' : quantos(pessoas, 'pessoa', 'pessoas'),
            align: 'right',
            className: 'tabular-nums whitespace-nowrap',
          },
        ]}
        rows={perfis}
        rowKey={({ id }) => id}
        rowLabel={({ nome }) => nome}
        error={isError && 'Erro ao carregar os perfis.'}
        empty={{
          icon: <ShieldCheck className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: `Nenhum perfil ${tipo}.`,
        }}
        actions={
          edicao &&
          ((perfil) => {
            const motivo = motivoParaNaoEditar(perfil, edicao, modoUso);
            return [
              { label: 'Editar', icon: Pencil, disabledReason: motivo, onSelect: () => setNoFormulario(perfil) },
              {
                label: 'Remover',
                icon: Trash2,
                tone: 'danger',
                disabledReason: motivo ?? motivoParaNaoRemover(perfil),
                onSelect: () => setARemover(perfil),
              },
            ];
          })
        }
      />

      <h3 className="mt-6 mb-3 text-sm font-semibold text-foreground">O que cada um permite</h3>
      <MatrizDePerfis titulo={`Permissões dos perfis ${tipo}`} escopo={escopo} perfis={perfis} isError={isError} />

      {noFormulario && edicao && (
        <PerfilFormDialog
          escopo={escopo}
          perfil={noFormulario === 'novo' ? undefined : noFormulario}
          permissoesQueFaltam={edicao.permissoesQueFaltam}
          onClose={() => setNoFormulario(null)}
        />
      )}
      {aRemover && (
        <ConfirmDialog
          title="Remover perfil?"
          description={
            <>
              O perfil <span className="font-medium text-foreground">&quot;{aRemover.nome}&quot;</span> deixa de
              existir. Ninguém o tem agora.
            </>
          }
          confirmLabel="Remover"
          pendingLabel="Removendo…"
          tone="danger"
          isPending={remover.isPending}
          onConfirm={() => remover.mutate(aRemover.id, { onSuccess: () => setARemover(null) })}
          onCancel={() => setARemover(null)}
        />
      )}
    </section>
  );
}
