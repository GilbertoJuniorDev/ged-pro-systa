'use client';

import { useEnderecamentos } from '@/hooks/use-enderecamento';
import { caminhoDoLocal } from '@/lib/enderecamento';

/** Caminho do local do Endereçamento onde o Arquivo está guardado ("Sede / Sala 2 / Caixa 7"). */
export function LocalDoArquivo({ enderecamentoId }: { readonly enderecamentoId: string | null }) {
  const { data: locais } = useEnderecamentos();
  return <>{caminhoDoLocal(enderecamentoId, locais ?? []) ?? '—'}</>;
}
