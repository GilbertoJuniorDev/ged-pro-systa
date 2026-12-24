'use client';

import { Info } from 'lucide-react';
import { PRODUCT_NAME } from '@ged/types';
import { Skeleton } from '@/components/ui/skeleton';
import { useSystemVersion } from '@/hooks/use-system-version';

export function VersionCard() {
  const { data, isError } = useSystemVersion();

  return (
    <section aria-labelledby="sobre-produto" className="rounded-card border border-border glass p-6 shadow-sm">
      <div className="mb-6 flex items-center gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
          <Info className="size-6" aria-hidden="true" />
        </span>
        <h2 id="sobre-produto" className="text-lg font-bold text-foreground">
          {PRODUCT_NAME}
        </h2>
      </div>

      <dl className="flex items-center justify-between gap-4 text-sm">
        <dt className="font-medium text-muted-foreground">Versão</dt>
        <dd className="font-semibold text-foreground">
          {data?.version ?? (isError ? 'Não foi possível consultar' : <Skeleton className="h-4 w-16" />)}
        </dd>
      </dl>
    </section>
  );
}
