import type { DocumentFase } from '@ged/types';
import { cn } from '@/lib/utils';
import { FASE_LABEL } from '@/lib/fases';

export function FaseBadge({ fase }: { readonly fase: DocumentFase }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
        fase === 'CORRENTE' ? 'bg-primary-soft text-primary' : 'bg-foreground/5 text-muted-foreground',
      )}
    >
      {FASE_LABEL[fase]}
    </span>
  );
}
