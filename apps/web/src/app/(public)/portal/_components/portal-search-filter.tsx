'use client';

import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import type { ModoUso } from '@ged/types';
import type { ClasseResumo } from '@/types';
import { rotuloClasse } from '@/lib/classes';
import { Combobox } from '@/components/ui/combobox';

interface PortalSearchFilterProps {
  readonly search: string;
  readonly onSearchChange: (value: string) => void;
  readonly classeId: string;
  readonly onClasseChange: (value: string) => void;
  /** As que têm documento público. Sem nenhuma, não há filtro. */
  readonly classes: readonly ClasseResumo[];
  /** `undefined` enquanto não se sabe. */
  readonly modoUso: ModoUso | undefined;
}

// No RED a Classe se chama Categoria.
const TODAS: Readonly<Record<ModoUso, string>> = { RED: 'Todas as categorias', GED: 'Todas as classes' };

const DEBOUNCE_MS = 400;

// Busca com debounce local (nice-to-have): mantém um rascunho controlado e só propaga
// para o pai (que dispara a query) depois que o usuário para de digitar.
export function PortalSearchFilter({
  search,
  onSearchChange,
  classeId,
  onClasseChange,
  classes,
  modoUso,
}: PortalSearchFilterProps) {
  const [draft, setDraft] = useState(search);

  useEffect(() => setDraft(search), [search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (draft !== search) onSearchChange(draft);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="relative flex-1">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Buscar por nome do documento…"
          aria-label="Buscar por nome do documento"
          className="min-h-11 w-full rounded-control border border-border bg-background py-2.5 pl-10 pr-3.5 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:border-transparent focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>
      {classes.length > 0 && (
        <div className="w-full sm:w-64">
          <Combobox
            value={classeId}
            onValueChange={onClasseChange}
            options={[
              { value: '', label: modoUso ? TODAS[modoUso] : 'Todas' },
              ...classes.map((classe) => ({ value: classe.id, label: rotuloClasse(classe) })),
            ]}
          />
        </div>
      )}
    </div>
  );
}
