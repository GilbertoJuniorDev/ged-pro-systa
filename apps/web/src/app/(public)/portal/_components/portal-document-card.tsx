import { FileText, Lock } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import type { PublicDocumentDto } from '@/types';
import { formatBytes } from '@/lib/utils';

interface PortalDocumentCardProps {
  readonly document: PublicDocumentDto;
  readonly onDownload: (document: PublicDocumentDto) => void;
}

export function PortalDocumentCard({ document, onDownload }: PortalDocumentCardProps) {
  return (
    <article className="flex flex-col rounded-card border border-border bg-surface p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft">
          <FileText className="h-5 w-5 text-primary" strokeWidth={1.75} aria-hidden="true" />
        </div>
        {document.exigeCadastro && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-warning ring-1 ring-inset ring-warning/40">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Cadastro
          </span>
        )}
      </div>

      <div className="mb-3 flex-1">
        <h3 className="line-clamp-2 break-words text-sm font-semibold text-foreground">{document.nome}</h3>
        {document.descricao && (
          <p className="mt-1 line-clamp-2 break-words text-xs text-muted-foreground">{document.descricao}</p>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {document.classe && (
          <span
            title={document.classe.nome}
            className="rounded-full px-2 py-0.5 font-medium ring-1 ring-inset ring-border"
          >
            {document.classe.codigo}
          </span>
        )}
        <span>{formatBytes(document.arquivoTamanho)}</span>
      </div>

      <button
        type="button"
        onClick={() => onDownload(document)}
        className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-pill bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
      >
        Baixar
      </button>
    </article>
  );
}

export function PortalDocumentCardSkeleton() {
  return (
    <div className="rounded-card border border-border bg-surface p-5">
      <Skeleton className="mb-3 h-10 w-10" />
      <Skeleton className="mb-2 h-4 w-2/3" />
      <Skeleton className="mb-4 h-3 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  );
}
