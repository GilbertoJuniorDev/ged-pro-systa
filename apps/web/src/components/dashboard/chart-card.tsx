import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface ChartCardProps {
  readonly title: string;
  readonly icon: LucideIcon;
  /** Mensagem no lugar do gráfico, quando não há o que mostrar. */
  readonly empty?: string | false;
  /** Abaixo do gráfico, ou da mensagem: o que ele não mostra. */
  readonly note?: ReactNode;
  readonly className?: string;
  readonly children: ReactNode;
}

/** Moldura dos gráficos do Dashboard. */
export function ChartCard({ title, icon: Icon, empty, note, className, children }: ChartCardProps) {
  return (
    <section
      aria-label={title}
      className={cn('flex min-w-0 flex-col rounded-card border border-border glass p-5 shadow-sm sm:p-6', className)}
    >
      <h3 className="mb-4 font-bold text-foreground">{title}</h3>
      {empty ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center text-muted-foreground">
          <Icon className="size-8" strokeWidth={1.5} aria-hidden="true" />
          <p className="text-sm">{empty}</p>
        </div>
      ) : (
        children
      )}
      {note}
    </section>
  );
}
