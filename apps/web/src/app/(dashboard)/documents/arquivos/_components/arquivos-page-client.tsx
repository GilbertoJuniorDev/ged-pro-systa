'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Plus } from 'lucide-react';
import { usePermissions } from '@/hooks/use-permissions';
import { ArquivosList } from '@/components/documents/arquivos/arquivos-list';
import { CreateArquivoDialog } from '@/components/documents/create-arquivo-dialog';
import { ExplorerSearch } from '@/components/documents/explorer/explorer-search';

export function ArquivosPageClient() {
  const { temNoDepartamento } = usePermissions();
  const [showCreate, setShowCreate] = useState(false);

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Arquivos</h1>
          <p className="text-muted-foreground">
            Cadastre e administre os arquivos do departamento. Abrir um arquivo leva aos dossiês dele, no
            Acervo.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
          <Link
            href="/documents?view=arquivos"
            className="flex min-h-11 items-center gap-1.5 self-start rounded-pill border border-border px-4 text-sm font-medium text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:self-auto"
          >
            Abrir no Acervo
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          {temNoDepartamento('GERENCIAR_ARQUIVOS') && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="flex min-h-11 cursor-pointer items-center gap-2 self-start rounded-pill bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:self-auto"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Novo Arquivo
            </button>
          )}
        </div>
      </div>

      <div className="mb-4 flex">
        <ExplorerSearch />
      </div>
      <ArquivosList />

      {showCreate && <CreateArquivoDialog onClose={() => setShowCreate(false)} />}
    </main>
  );
}
