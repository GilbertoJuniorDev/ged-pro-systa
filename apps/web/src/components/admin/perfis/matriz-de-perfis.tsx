'use client';

import { useId } from 'react';
import { Check, Minus, ShieldCheck } from 'lucide-react';
import { permissoesVisiveis, type Escopo, type PerfilDto } from '@ged/types';
import { ListTable } from '@/components/ui/list-table';
import { useModoUso } from '@/hooks/use-modo-uso';

interface Props {
  readonly titulo: string;
  readonly explicacao: string;
  readonly escopo: Escopo;
  /** De todos os escopos; `undefined` enquanto carrega. */
  readonly perfis: readonly PerfilDto[] | undefined;
  readonly isError: boolean;
}

function Marca({ tem }: { readonly tem: boolean }) {
  const Icone = tem ? Check : Minus;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icone className={tem ? 'size-5 text-success' : 'size-5'} aria-hidden="true" />
      <span className="md:sr-only">{tem ? 'Sim' : 'Não'}</span>
    </span>
  );
}

/** Uma linha por permissão e uma coluna por perfil do escopo, só para consulta. */
export function MatrizDePerfis({ titulo, explicacao, escopo, perfis, isError }: Props) {
  const tituloId = useId();
  const { modoUso } = useModoUso();
  const doEscopo = perfis?.filter((perfil) => perfil.escopo === escopo) ?? [];
  const comDescricao = doEscopo.filter(({ descricao }) => descricao);

  return (
    <section aria-labelledby={tituloId}>
      <h2 id={tituloId} className="text-lg font-bold text-foreground">
        {titulo}
      </h2>
      <p className="text-sm text-muted-foreground">{explicacao}</p>

      {comDescricao.length > 0 && (
        <dl className="mt-4 space-y-1 text-sm">
          {comDescricao.map(({ id, nome, descricao }) => (
            <div key={id}>
              <dt className="inline font-medium text-foreground">{nome}: </dt>
              <dd className="inline text-muted-foreground">{descricao}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-4">
        <ListTable
          label={titulo}
          columns={[
            {
              header: 'Permissão',
              cell: ({ rotulo }) => rotulo,
              note: ({ descricao }) => <p className="text-xs font-normal text-muted-foreground">{descricao}</p>,
              className: 'md:min-w-56',
            },
            ...doEscopo.map(({ nome, permissoes }) => ({
              header: nome,
              cell: ({ codigo }: { readonly codigo: PerfilDto['permissoes'][number] }) => (
                <Marca tem={permissoes.includes(codigo)} />
              ),
              align: 'center' as const,
            })),
          ]}
          rows={perfis && permissoesVisiveis(escopo, modoUso)}
          rowKey={({ codigo }) => codigo}
          rowLabel={({ rotulo }) => rotulo}
          error={isError && 'Erro ao carregar os perfis.'}
          empty={{
            icon: <ShieldCheck className="size-8" strokeWidth={1.5} aria-hidden="true" />,
            title: 'Nenhuma permissão.',
          }}
        />
      </div>
    </section>
  );
}
