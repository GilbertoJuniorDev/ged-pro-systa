'use client';

import { useEffect, useState } from 'react';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { SearchInput } from '@/components/ui/search-input';

/** Busca da lista aberta, guardada no endereço. */
export function ExplorerSearch() {
  const { params, setParams } = useExplorerParams();
  const [searchInput, setSearchInput] = useState(params.q);
  const debouncedSearch = useDebouncedValue(searchInput, 300);

  // URL search term changed elsewhere (tab switch, browser back), or an item was opened before
  // the typed text reached the URL — resync the input.
  useEffect(() => {
    setSearchInput(params.q);
  }, [params.q, params.arquivo, params.dossie]);

  useEffect(() => {
    if (debouncedSearch !== params.q) {
      setParams({ q: debouncedSearch, page: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  return (
    <SearchInput
      value={searchInput}
      onChange={setSearchInput}
      placeholder="Buscar por nome, código…"
      className="w-full sm:max-w-xs"
    />
  );
}
