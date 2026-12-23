import type { ReactNode } from 'react';
import { FileText, FolderOpen, ShieldCheck, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface BrandPanelProps {
  readonly title: string;
  readonly description: string;
  readonly children?: ReactNode;
}

/** Folhas do desenho, da de trás para a da frente. */
const SHEETS: readonly { readonly icon: LucideIcon; readonly position: string }[] = [
  { icon: FolderOpen, position: 'left-0 top-10 -rotate-6' },
  { icon: ShieldCheck, position: 'right-0 top-6 rotate-6' },
  { icon: FileText, position: 'left-1/2 top-0 -translate-x-1/2' },
];

/**
 * Painel da marca nas telas de entrada. O texto usa só `brand-foreground`, sem opacidade, sobre o
 * degradê escurecido: é o par que atinge 4,5:1 com qualquer Paleta. O desenho fica acima do texto,
 * nunca atrás dele.
 */
export function BrandPanel({ title, description, children }: BrandPanelProps) {
  return (
    <aside className="flex w-full flex-col items-center justify-center gap-12 rounded-dialog bg-brand-gradient px-10 py-12 text-center text-brand-foreground">
      <div aria-hidden="true" className="relative h-52 w-80">
        {SHEETS.map(({ icon: Icon, position }) => (
          <div
            key={position}
            className={cn('absolute w-36 rounded-card border border-border bg-surface p-4 shadow-lg', position)}
          >
            <span className="flex size-10 items-center justify-center rounded-control bg-primary-soft text-primary">
              <Icon className="size-5" />
            </span>
            <span className="mt-5 block h-2 rounded-pill bg-border" />
            <span className="mt-2.5 block h-2 rounded-pill bg-border" />
            <span className="mt-2.5 block h-2 w-2/3 rounded-pill bg-border" />
          </div>
        ))}
      </div>

      <div className="max-w-lg">
        <h2 className="text-3xl font-bold leading-tight xl:text-4xl">{title}</h2>
        <p className="mt-4 text-lg">{description}</p>
        {children && <div className="mt-8">{children}</div>}
      </div>
    </aside>
  );
}
