import type { SituacaoDocumento } from '@/types';

// Situação (só no RED): Ativo, ou Arquivado quando o Dossiê ou o Arquivo do Documento
// foi encerrado. A API a envia só no RED.
const META: Record<SituacaoDocumento, { label: string; cls: string }> = {
  ATIVO: { label: 'Ativo', cls: 'ring-1 ring-inset ring-success/40 text-success' },
  ARQUIVADO: { label: 'Arquivado', cls: 'bg-foreground/5 text-muted-foreground' },
};

export function SituacaoBadge({ situacao }: { readonly situacao: SituacaoDocumento }) {
  const meta = META[situacao];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${meta.cls}`}
    >
      {meta.label}
    </span>
  );
}
