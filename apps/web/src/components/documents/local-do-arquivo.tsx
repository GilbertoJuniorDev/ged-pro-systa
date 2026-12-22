'use client';

import { SUPORTE_ARQUIVO, type ArquivoDto } from '@/types';
import { useEnderecamentos } from '@/hooks/use-enderecamento';
import { caminhoDoLocal, caminhoResumidoDoLocal } from '@/lib/enderecamento';

interface Props {
  readonly arquivo: Pick<ArquivoDto, 'enderecamentoId' | 'suporte'>;
  /** Nas listas. */
  readonly resumido?: boolean;
}

/** Onde o Arquivo está guardado: o caminho no Endereçamento, "Digital" ou "Sem local". */
export function LocalDoArquivo({ arquivo, resumido = false }: Props) {
  const { data: locais } = useEnderecamentos();
  const { enderecamentoId, suporte } = arquivo;
  if (enderecamentoId === null) return suporte === SUPORTE_ARQUIVO.DIGITAL ? 'Digital' : 'Sem local';

  const completo = caminhoDoLocal(enderecamentoId, locais ?? []) ?? '—';
  if (!resumido) return completo;
  return <span title={completo}>{caminhoResumidoDoLocal(enderecamentoId, locais ?? []) ?? '—'}</span>;
}
