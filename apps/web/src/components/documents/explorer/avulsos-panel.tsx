'use client';

import { useExplorerParams, type AvulsosView } from '@/hooks/use-explorer-params';
import { cn } from '@/lib/utils';
import { AvulsosDossies } from './avulsos-dossies';
import { DocumentsList } from './documents-list';

const SUB_TABS: readonly { value: AvulsosView; label: string }[] = [
  { value: 'documentos', label: 'Documentos avulsos' },
  { value: 'dossies', label: 'Dossiês avulsos' },
];

export function AvulsosPanel() {
  const { params, setParams } = useExplorerParams();

  return (
    <>
      <div
        role="group"
        aria-label="Tipo de avulso"
        className="mb-4 flex w-fit gap-1 rounded-pill border border-border p-1"
      >
        {SUB_TABS.map(({ value, label }) => {
          const isActive = params.avulsos === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={isActive}
              onClick={() => setParams({ avulsos: value, page: undefined })}
              className={cn(
                'min-h-11 cursor-pointer rounded-pill px-3 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4',
                isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
      {params.avulsos === 'documentos' ? <DocumentsList avulsos /> : <AvulsosDossies />}
    </>
  );
}
