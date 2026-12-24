'use client';

import { FileStack } from 'lucide-react';
import { Pagination } from '@/components/ui/pagination';
import type { PublicDocumentDto } from '@/types';
import { PortalDocumentCard, PortalDocumentCardSkeleton } from './portal-document-card';

interface PortalDocumentsGridProps {
  readonly documents: readonly PublicDocumentDto[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly onPageChange: (page: number) => void;
  readonly onDownload: (document: PublicDocumentDto) => void;
}

export function PortalDocumentsGrid({
  documents,
  total,
  page,
  limit,
  isLoading,
  isError,
  onPageChange,
  onDownload,
}: PortalDocumentsGridProps) {
  if (isError) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <p className="rounded-control border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          Erro ao carregar documentos. Tente novamente em instantes.
        </p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <h2 className="mb-5 text-xl font-semibold text-foreground">
        {isLoading
          ? 'Documentos'
          : `${total} documento${total !== 1 ? 's' : ''} encontrado${total !== 1 ? 's' : ''}`}
      </h2>

      {!isLoading && documents.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-border bg-surface px-4 py-16 text-center text-muted-foreground">
          <FileStack className="h-8 w-8" strokeWidth={1.5} aria-hidden="true" />
          <p>Nenhum documento encontrado com os filtros atuais.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {isLoading
            ? Array.from({ length: 6 }).map((_, i) => <PortalDocumentCardSkeleton key={i} />)
            : documents.map((doc) => (
                <PortalDocumentCard key={doc.id} document={doc} onDownload={onDownload} />
              ))}
        </div>
      )}

      <Pagination
        total={total}
        page={page}
        limit={limit}
        onPageChange={onPageChange}
        itemLabel={['documento', 'documentos']}
      />
    </section>
  );
}
