'use client';

import Link from 'next/link';
import { FileStack } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import type { NivelAcesso, DocumentDto, DocumentFase } from '@/types';
import { CompartilhadoBadge } from '@/components/documents/compartilhado-badge';
import { FASE_LABEL } from '@/lib/fases';
import { cn } from '@/lib/utils';

type RecentDocument = Pick<
  DocumentDto,
  'id' | 'nome' | 'createdAt' | 'nivelAcesso' | 'fase' | 'protocoladoPor' | 'compartilhadoPor'
>;

interface RecentDocumentsListProps {
  readonly documents: readonly RecentDocument[];
  readonly isLoading: boolean;
  readonly isError: boolean;
  /** Sem poder visualizar o Acervo, o Detalhe não abre: a linha não é um link. */
  readonly abreDetalhe: boolean;
}

const NIVEL_ACESSO_BADGE: Record<NivelAcesso, string> = {
  PUBLICO: 'bg-foreground/5 text-muted-foreground',
  RESTRITO: 'ring-1 ring-inset ring-warning/40 text-warning',
  SIGILOSO: 'ring-1 ring-inset ring-danger/40 text-danger',
};

const NIVEL_ACESSO_LABEL: Record<NivelAcesso, string> = {
  PUBLICO: 'Público',
  RESTRITO: 'Restrito',
  SIGILOSO: 'Sigiloso',
};

const FASE_BADGE: Record<DocumentFase, string> = {
  CORRENTE: 'bg-primary-soft text-primary',
  INTERMEDIARIA: 'bg-foreground/5 text-muted-foreground',
  PERMANENTE: 'bg-foreground/5 text-muted-foreground',
};

const ROW = 'flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR');
}

function SkeletonRow() {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-4 w-16" />
    </div>
  );
}

// `null`: a conta foi removida, ou o documento é anterior ao registro do autor.
function autoria({ protocoladoPor, createdAt }: RecentDocument): string {
  return `Protocolado por ${protocoladoPor ?? 'usuário removido ou não registrado'} em ${formatDate(createdAt)}`;
}

/** Presentational — loading/error/data are owned by the caller (`useDocuments({ limit: 5 })`). */
export function RecentDocumentsList({ documents, isLoading, isError, abreDetalhe }: RecentDocumentsListProps) {
  if (isError) {
    return <p className="text-danger text-sm">Erro ao carregar documentos recentes.</p>;
  }

  if (isLoading) {
    return (
      <div className="divide-y divide-border">
        {Array.from({ length: 5 }).map((_, i) => (
          <SkeletonRow key={i} />
        ))}
      </div>
    );
  }

  if (documents.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-muted-foreground">
        <FileStack className="h-8 w-8" strokeWidth={1.5} aria-hidden="true" />
        <p className="text-sm">Nenhum documento recente.</p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-border">
      {documents.map((doc) =>
        abreDetalhe ? (
          <Link
            key={doc.id}
            href={`/documents/${doc.id}`}
            className={cn(ROW, 'group focus:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
          >
            <Conteudo doc={doc} />
          </Link>
        ) : (
          <div key={doc.id} className={ROW}>
            <Conteudo doc={doc} />
          </div>
        ),
      )}
    </div>
  );
}

function Conteudo({ doc }: { readonly doc: RecentDocument }) {
  return (
    <>
      <div className="min-w-0 flex-1">
        <p className="font-medium break-words text-foreground transition-colors group-hover:text-primary sm:truncate">
          {doc.nome}
        </p>
        <p className="text-xs break-words text-muted-foreground">{autoria(doc)}</p>
        {doc.compartilhadoPor && (
          <p className="mt-1">
            <CompartilhadoBadge por={doc.compartilhadoPor} />
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-2">
        {/* Fase só vem da API no modo GED. */}
        {doc.fase && (
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${FASE_BADGE[doc.fase]}`}>
            {FASE_LABEL[doc.fase]}
          </span>
        )}
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${NIVEL_ACESSO_BADGE[doc.nivelAcesso]}`}>
          {NIVEL_ACESSO_LABEL[doc.nivelAcesso]}
        </span>
      </div>
    </>
  );
}
