import { Share2 } from 'lucide-react';

interface Props {
  /** O nome do departamento dono. */
  readonly por: string;
}

/** Selo de um Documento que está na lista do Departamento ativo porque o departamento dono o compartilhou. */
export function CompartilhadoBadge({ por }: Props) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-control px-2 py-0.5 text-xs font-medium text-muted-foreground ring-1 ring-inset ring-border">
      <Share2 className="size-3 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">Compartilhado por {por}</span>
    </span>
  );
}
