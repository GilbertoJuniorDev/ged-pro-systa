'use client';

import { useMemo, useState } from 'react';
import type { ComboboxOption } from '@/components/ui/combobox';
import { usePublicClasses, usePublicDocuments } from '@/hooks/use-public-documents';
import { PortalHero } from './portal-hero';
import { PortalDestaques } from './portal-destaques';
import { PortalRecentes } from './portal-recentes';
import { PortalSearchFilter } from './portal-search-filter';
import { PortalDocumentsGrid } from './portal-documents-grid';
import { CadastroDownloadModal } from './cadastro-download-modal';
import { usePortalDownload } from './use-portal-download';

const PAGE_LIMIT = 12;

// Orquestrador do portal: mantém o estado de busca/filtro/paginação e o resultado de
// usePublicDocuments aqui (em vez de dentro do grid). As opções do filtro de Classe vêm de
// usePublicClasses() (GET /public/documents/classes) — a lista completa de Classes com pelo
// menos um documento público, independente da página/filtro atualmente carregado — e não
// são derivadas da página de resultados corrente (o que esconderia Classes fora da
// página atual e faria a própria lista de opções encolher ao aplicar um filtro).
interface PortalPageClientProps {
  readonly heroTitle: string;
  readonly heroSubtitle: string;
}

export function PortalPageClient({ heroTitle, heroSubtitle }: PortalPageClientProps) {
  const [search, setSearch] = useState('');
  const [classeId, setClasseId] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, isError } = usePublicDocuments({
    search: search.trim() || undefined,
    classeId: classeId || undefined,
    page,
    limit: PAGE_LIMIT,
  });

  const { data: classesData } = usePublicClasses();

  const { pendingDocument, requestDownload, closeModal } = usePortalDownload();

  const classeOptions = useMemo<ComboboxOption[]>(() => {
    return [
      { value: '', label: 'Todas as classes' },
      ...(classesData ?? []).map((classe) => ({
        value: classe.id,
        label: `${classe.codigo} — ${classe.nome}`,
      })),
    ];
  }, [classesData]);

  function handleSearchChange(value: string) {
    setSearch(value);
    setPage(1);
  }

  function handleClasseChange(value: string) {
    setClasseId(value);
    setPage(1);
  }

  return (
    <>
      <PortalHero heroTitle={heroTitle} heroSubtitle={heroSubtitle} />
      <PortalDestaques onDownload={requestDownload} />
      <PortalRecentes onDownload={requestDownload} />

      <section className="mx-auto max-w-6xl px-4 pb-6 sm:px-6">
        <PortalSearchFilter
          search={search}
          onSearchChange={handleSearchChange}
          classeId={classeId}
          onClasseChange={handleClasseChange}
          classeOptions={classeOptions}
        />
      </section>

      <PortalDocumentsGrid
        documents={data?.data ?? []}
        total={data?.total ?? 0}
        page={data?.page ?? page}
        limit={data?.limit ?? PAGE_LIMIT}
        isLoading={isLoading}
        isError={isError}
        onPageChange={setPage}
        onDownload={requestDownload}
      />

      {pendingDocument && <CadastroDownloadModal document={pendingDocument} onClose={closeModal} />}
    </>
  );
}
