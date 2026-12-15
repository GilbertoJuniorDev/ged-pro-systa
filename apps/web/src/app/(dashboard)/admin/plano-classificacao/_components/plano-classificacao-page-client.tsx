'use client';

import { useState } from 'react';
import { useClasses, useDeleteClasse } from '@/hooks/use-classes';
import { useModoUso } from '@/hooks/use-modo-uso';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/empty-state';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ClasseTree } from '@/components/admin/plano-classificacao/classe-tree';
import { ClasseFormDialog } from '@/components/admin/plano-classificacao/classe-form-dialog';
import { TemporalidadePanel } from '@/components/admin/plano-classificacao/temporalidade-panel';
import {
  BUTTON_PRIMARY_CLASS,
  BUTTON_SECONDARY_CLASS,
} from '@/components/admin/plano-classificacao/form-styles';

type Dialogo = 'criar' | 'editar' | 'remover' | null;

export function PlanoClassificacaoPageClient() {
  const { data: classes, isLoading, isError } = useClasses();
  const remove = useDeleteClasse();
  // No RED a Classe é só categoria: Temporalidade não existe.
  const { isGed } = useModoUso();
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const selecionada = classes?.find((c) => c.id === selecionadaId) ?? null;

  return (
    <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-6 lg:p-8">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Plano de Classificação</h2>
          <p className="text-muted-foreground">
            {isGed
              ? 'Classes hierárquicas do Acervo e a Temporalidade versionada de cada Classe folha.'
              : 'Classes hierárquicas usadas como categorias do Acervo.'}
          </p>
        </div>
        <button type="button" onClick={() => setDialogo('criar')} className={BUTTON_PRIMARY_CLASS}>
          Nova Classe
        </button>
      </div>

      {isLoading && <Spinner />}
      {isError && <p className="text-sm text-danger">Não foi possível carregar o Plano de Classificação.</p>}
      {classes && classes.length === 0 && <EmptyState title="Nenhuma Classe cadastrada." />}

      {classes && classes.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-surface p-4">
            <ClasseTree classes={classes} selecionadaId={selecionadaId} onSelecionar={setSelecionadaId} />
          </div>
          <div className="rounded-2xl border border-border bg-surface p-6">
            {selecionada ? (
              <>
                <div className="mb-6 flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-foreground">
                      {selecionada.codigo} — {selecionada.nome}
                    </h3>
                    {selecionada.descricao && (
                      <p className="text-sm text-muted-foreground">{selecionada.descricao}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button type="button" onClick={() => setDialogo('editar')} className={BUTTON_SECONDARY_CLASS}>
                      Editar
                    </button>
                    <button type="button" onClick={() => setDialogo('remover')} className={BUTTON_SECONDARY_CLASS}>
                      Remover
                    </button>
                  </div>
                </div>
                {isGed && <TemporalidadePanel classe={selecionada} />}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {isGed ? 'Selecione uma Classe para ver sua Temporalidade.' : 'Selecione uma Classe.'}
              </p>
            )}
          </div>
        </div>
      )}

      {dialogo === 'criar' && <ClasseFormDialog classes={classes ?? []} onClose={() => setDialogo(null)} />}
      {dialogo === 'editar' && selecionada && (
        <ClasseFormDialog classes={classes ?? []} classe={selecionada} onClose={() => setDialogo(null)} />
      )}
      {dialogo === 'remover' && selecionada && (
        <ConfirmDialog
          title="Remover Classe"
          description={`Remover a Classe ${selecionada.codigo} — ${selecionada.nome}? Só é possível remover Classe sem filhas, sem Temporalidade e sem itens classificados.`}
          confirmLabel="Remover"
          pendingLabel="Removendo…"
          tone="danger"
          isPending={remove.isPending}
          onConfirm={() =>
            remove.mutate(selecionada.id, {
              onSuccess: () => {
                setSelecionadaId(null);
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
