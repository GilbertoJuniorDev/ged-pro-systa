import type { ReactNode } from 'react';
import { Info } from 'lucide-react';

/** Quadro só de leitura que explica uma regra perto do campo a que ela se aplica. */
export function InfoNote({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-control border border-border bg-foreground/5 p-3 text-sm text-foreground">
      <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
      <div className="min-w-0 space-y-1 wrap-anywhere">{children}</div>
    </div>
  );
}
