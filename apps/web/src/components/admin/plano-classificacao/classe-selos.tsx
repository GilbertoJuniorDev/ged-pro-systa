import type { ClasseDto } from '@/types';

const SELO = 'inline-flex shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset';

/** Situação da Classe em texto: inativa e restrita a departamentos. Vazio quando não há o que dizer. */
export function ClasseSelos({ classe }: { readonly classe: ClasseDto }) {
  if (classe.isActive && classe.departamentoIds.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {!classe.isActive && <span className={`${SELO} text-muted-foreground ring-muted-foreground/40`}>Inativa</span>}
      {classe.departamentoIds.length > 0 && <span className={`${SELO} text-info ring-info/40`}>Restrita</span>}
    </span>
  );
}
