'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { EnderecamentoDto } from '@/types';
import { useDeleteEnderecamento, useEnderecamentos } from '@/hooks/use-enderecamento';
import { useArquivosNoLocal } from '@/hooks/use-arquivos';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/empty-state';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { caminhoDoLocal, NIVEL_ENDERECAMENTO_LABEL, niveisPermitidosSob } from '@/lib/enderecamento';
import { BUTTON_PRIMARY_CLASS, BUTTON_SECONDARY_CLASS } from '../plano-classificacao/form-styles';
import { EnderecamentoTree } from './enderecamento-tree';
import { LocalFormDialog } from './local-form-dialog';

type Dialogo = 'criar-raiz' | 'criar-sublocal' | 'editar' | 'remover' | null;

function ArquivosGuardados({
  local,
  locais,
}: {
  readonly local: EnderecamentoDto;
  readonly locais: readonly EnderecamentoDto[];
}) {
  const { data, isLoading } = useArquivosNoLocal(local.id);

  return (
    <section aria-labelledby="arquivos-guardados-titulo">
      <h4 id="arquivos-guardados-titulo" className="mb-1 text-sm font-semibold text-foreground">
        Arquivos guardados
      </h4>
      <p className="mb-3 text-xs text-muted-foreground">Inclui os sublocais. Só aparecem Arquivos dos seus departamentos.</p>
      {isLoading && <Spinner />}
      {data && data.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Nenhum Arquivo guardado neste local.</p>
      )}
      {data && data.data.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {data.data.map((arquivo) => (
            <li key={arquivo.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <Link href={`/documents/arquivos/${arquivo.id}`} className="min-w-0 truncate text-foreground hover:text-primary">
                <span className="font-mono text-muted-foreground">{arquivo.codigo}</span> {arquivo.nome}
              </Link>
              <span className="shrink-0 text-xs text-muted-foreground">
                {caminhoDoLocal(arquivo.enderecamentoId, locais)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {data && data.total > data.data.length && (
        <p className="mt-2 text-xs text-muted-foreground">
          Mostrando {data.data.length} de {data.total} Arquivos.
        </p>
      )}
    </section>
  );
}

export function EnderecamentoPageClient() {
  const { data: locais, isLoading, isError } = useEnderecamentos();
  const remove = useDeleteEnderecamento();
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const selecionado = locais?.find((l) => l.id === selecionadoId) ?? null;
  const caminho = selecionado ? caminhoDoLocal(selecionado.id, locais ?? []) : null;

  return (
    <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-6 lg:p-8">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Endereçamento</h2>
          <p className="text-muted-foreground">
            Locais físicos de guarda dos Arquivos: prédio, sala, estante, prateleira e caixa.
          </p>
        </div>
        <button type="button" onClick={() => setDialogo('criar-raiz')} className={BUTTON_PRIMARY_CLASS}>
          Novo local
        </button>
      </div>

      {isLoading && <Spinner />}
      {isError && <p className="text-sm text-danger">Não foi possível carregar o Endereçamento.</p>}
      {locais && locais.length === 0 && <EmptyState title="Nenhum local cadastrado." />}

      {locais && locais.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-surface p-4">
            <EnderecamentoTree locais={locais} selecionadoId={selecionadoId} onSelecionar={setSelecionadoId} />
          </div>
          <div className="rounded-2xl border border-border bg-surface p-6">
            {selecionado ? (
              <>
                <div className="mb-6 flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-foreground">{caminho}</h3>
                    <p className="text-sm text-muted-foreground">{NIVEL_ENDERECAMENTO_LABEL[selecionado.nivel]}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-2">
                    {niveisPermitidosSob(selecionado.nivel).length > 0 && (
                      <button type="button" onClick={() => setDialogo('criar-sublocal')} className={BUTTON_SECONDARY_CLASS}>
                        Adicionar sublocal
                      </button>
                    )}
                    <button type="button" onClick={() => setDialogo('editar')} className={BUTTON_SECONDARY_CLASS}>
                      Editar
                    </button>
                    <button type="button" onClick={() => setDialogo('remover')} className={BUTTON_SECONDARY_CLASS}>
                      Remover
                    </button>
                  </div>
                </div>
                <ArquivosGuardados local={selecionado} locais={locais} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Selecione um local para ver o que está guardado nele.
              </p>
            )}
          </div>
        </div>
      )}

      {dialogo === 'criar-raiz' && <LocalFormDialog locais={locais ?? []} onClose={() => setDialogo(null)} />}
      {dialogo === 'criar-sublocal' && selecionado && (
        <LocalFormDialog locais={locais ?? []} pai={selecionado} onClose={() => setDialogo(null)} />
      )}
      {dialogo === 'editar' && selecionado && (
        <LocalFormDialog locais={locais ?? []} local={selecionado} onClose={() => setDialogo(null)} />
      )}
      {dialogo === 'remover' && selecionado && (
        <ConfirmDialog
          title="Remover local"
          description={`Remover ${caminho}? Só é possível remover local sem sublocais e sem Arquivos guardados.`}
          confirmLabel="Remover"
          pendingLabel="Removendo…"
          tone="danger"
          isPending={remove.isPending}
          onConfirm={() =>
            remove.mutate(selecionado.id, {
              onSuccess: () => {
                setSelecionadoId(null);
                setDialogo(null);
              },
            })
          }
          onCancel={() => setDialogo(null)}
        />
      )}
    </main>
  );
}
