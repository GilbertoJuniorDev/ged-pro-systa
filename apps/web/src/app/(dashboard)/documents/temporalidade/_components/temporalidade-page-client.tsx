'use client';

import { useState } from 'react';
import { useClasses } from '@/hooks/use-classes';
import { rotuloClasse } from '@/lib/classes';
import { cn } from '@/lib/utils';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/empty-state';
import { TemporalidadePanel } from '@/components/admin/plano-classificacao/temporalidade-panel';

export function TemporalidadePageClient() {
  const { data: classes, isLoading, isError } = useClasses();
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  // Só Classe folha tem Temporalidade.
  const folhas = (classes ?? [])
    .filter((c) => c.folha)
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }));
  const selecionada = folhas.find((c) => c.id === selecionadaId) ?? null;

  return (
    <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-foreground">Temporalidade</h2>
        <p className="text-muted-foreground">
          Prazos de guarda corrente e intermediário, evento de início e Destinação de cada Classe
          folha do Plano de Classificação. Cada alteração publica uma nova versão.
        </p>
      </div>

      {isLoading && <Spinner />}
      {isError && <p className="text-sm text-danger">Não foi possível carregar as Classes.</p>}
      {classes && folhas.length === 0 && (
        <EmptyState title="Nenhuma Classe folha cadastrada no Plano de Classificação." />
      )}

      {folhas.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ul className="rounded-2xl border border-border bg-surface p-2">
            {folhas.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setSelecionadaId(c.id)}
                  className={cn(
                    'w-full rounded-lg px-3 py-2 text-left text-sm transition-colors',
                    c.id === selecionadaId
                      ? 'bg-primary-soft text-primary'
                      : 'text-foreground hover:bg-foreground/5',
                  )}
                >
                  {rotuloClasse(c)}
                  {!c.isActive && <span className="ml-2 text-xs text-muted-foreground">(inativa)</span>}
                </button>
              </li>
            ))}
          </ul>
          <div className="rounded-2xl border border-border bg-surface p-6">
            {selecionada ? (
              <TemporalidadePanel classe={selecionada} />
            ) : (
              <p className="text-sm text-muted-foreground">Selecione uma Classe para ver sua Temporalidade.</p>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
