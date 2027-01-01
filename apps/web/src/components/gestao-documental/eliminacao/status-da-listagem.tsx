import type { StatusListagem } from '@ged/types';
import { cn } from '@/lib/utils';

const STATUS: Readonly<Record<StatusListagem, { readonly texto: string; readonly cor: string }>> = {
  MONTADA: { texto: 'Aguardando aprovação', cor: 'text-warning ring-warning/40' },
  APROVADA: { texto: 'Aprovada', cor: 'text-info ring-info/40' },
  EM_EDITAL: { texto: 'Em Edital', cor: 'text-info ring-info/40' },
  EXECUTADA: { texto: 'Executada', cor: 'text-success ring-success/40' },
  RECUSADA: { texto: 'Recusada', cor: 'text-danger ring-danger/40' },
  CANCELADA: { texto: 'Cancelada', cor: 'text-muted-foreground ring-border' },
};

export function StatusDaListagem({ status }: { readonly status: StatusListagem }) {
  const { texto, cor } = STATUS[status];
  return (
    <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', cor)}>
      {texto}
    </span>
  );
}
