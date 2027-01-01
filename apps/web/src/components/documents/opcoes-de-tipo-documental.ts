'use client';

import type { ComboboxOption } from '@/components/ui/combobox';
import { useTiposDocumentais } from '@/hooks/use-tipos-documentais';

/** Só os ativos podem ser escolhidos; os inativos seguem nos documentos que já os usam. */
export function useOpcoesDeTipoDocumental(): readonly ComboboxOption[] {
  const { data } = useTiposDocumentais();
  return (data ?? []).filter((tipo) => tipo.isActive).map((tipo) => ({ value: tipo.id, label: tipo.nome }));
}
