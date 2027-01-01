'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Plus, Trash2 } from 'lucide-react';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { useArquivo } from '@/hooks/use-arquivos';
import { useDossie } from '@/hooks/use-dossies';
import { usePermissions } from '@/hooks/use-permissions';
import { tituloDoArquivo } from '@/lib/arquivos';
import { DocumentsExplorer } from '@/components/documents/explorer/documents-explorer';
import { ExplorerBreadcrumb } from '@/components/documents/explorer/explorer-breadcrumb';
import { EXPLORER_VIEW_LABELS } from '@/components/documents/explorer/explorer-tabs';
import { CreateArquivoDialog } from '@/components/documents/create-arquivo-dialog';
import { CreateDossieDialog } from '@/components/documents/create-dossie-dialog';

export function DocumentsPageClient() {
  const { params, mode } = useExplorerParams();
  const { temNoDepartamento } = usePermissions();
  const [showCreateArquivo, setShowCreateArquivo] = useState(false);
  const [showCreateDossie, setShowCreateDossie] = useState(false);
  // Mesmas queries do DocumentsExplorer — o React Query compartilha o cache.
  const { data: dossie } = useDossie(params.dossie);
  // Um Dossiê aberto por fora do Arquivo também mostra na trilha o Arquivo em que está.
  const { data: arquivo } = useArquivo(params.arquivo ?? dossie?.arquivoId ?? undefined);

  const selectionTitle =
    mode === 'dossie-drill' && dossie
      ? dossie.nome
      : mode === 'arquivo-drill' && arquivo
        ? tituloDoArquivo(arquivo)
        : EXPLORER_VIEW_LABELS[params.view];

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <ExplorerBreadcrumb
            arquivo={mode === 'view' ? undefined : arquivo}
            dossie={mode === 'dossie-drill' ? dossie : undefined}
          />
          <h2 className="truncate text-2xl font-bold text-foreground">{selectionTitle}</h2>
          <p className="text-muted-foreground">
            Explore arquivos, dossiês e documentos em um só lugar.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:shrink-0">
          {temNoDepartamento('GERENCIAR_LIXEIRA') && (
            <Link
              href="/documents/lixeira"
              className="flex items-center gap-2 rounded-pill border border-border px-4 py-2 pointer-coarse:min-h-11 text-sm font-medium text-foreground transition-colors hover:border-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Lixeira
            </Link>
          )}
          {params.view === 'arquivos' ? (
            temNoDepartamento('GERENCIAR_ARQUIVOS') && (
              <button
                onClick={() => setShowCreateArquivo(true)}
                className="flex cursor-pointer items-center gap-2 rounded-pill bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                <Plus className="h-4 w-4" />
                Novo Arquivo
              </button>
            )
          ) : params.view === 'dossies' ? (
            temNoDepartamento('GERENCIAR_DOSSIES') && (
              <button
                onClick={() => setShowCreateDossie(true)}
                className="flex cursor-pointer items-center gap-2 rounded-pill bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                <Plus className="h-4 w-4" />
                Novo Dossiê
              </button>
            )
          ) : (
            temNoDepartamento('PROTOCOLAR') && (
              <Link
                href="/documents/upload"
                className="flex items-center gap-2 rounded-pill bg-primary px-4 py-2 pointer-coarse:min-h-11 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                <Plus className="h-4 w-4" />
                Protocolar documento
              </Link>
            )
          )}
        </div>
      </div>

      <DocumentsExplorer />

      {showCreateArquivo && <CreateArquivoDialog onClose={() => setShowCreateArquivo(false)} />}
      {showCreateDossie && <CreateDossieDialog onClose={() => setShowCreateDossie(false)} />}
    </main>
  );
}
