'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AtoDto, PaginaDeItens, PaginatedResult, RegistrarAtoInput, TipoAto } from '@ged/types';
import { mensagemDeErro } from '@/lib/mensagem-de-erro';
import { apiClient } from '../lib/api-client';
import { invalidarAcervo } from './invalidar-acervo';

interface FiltroDeAtos {
  readonly tipo: TipoAto;
  /** Sem ele, não há consulta: a API o exige. */
  readonly departamentoId: string | undefined;
  readonly page: number;
  readonly limit: number;
}

export interface FiltroDeItensDoAto extends FiltroDeAtos {
  readonly classeId?: string;
  /** Em Transferências: só os que já cumpriram o prazo da Fase Corrente. */
  readonly aptos?: boolean;
}

function query({ tipo, departamentoId, classeId, aptos, page, limit }: FiltroDeItensDoAto): string {
  const params = new URLSearchParams({ tipo, departamentoId: departamentoId ?? '' });
  if (classeId) params.set('classeId', classeId);
  if (aptos) params.set('aptos', 'true');
  params.set('page', String(page));
  params.set('limit', String(limit));
  return params.toString();
}

/** O que pode ser transferido ou recolhido, com o que ainda falta aos demais. */
export function useItensDoAto(filtro: FiltroDeItensDoAto) {
  const { data: session } = useSession();
  const token = session?.user?.accessToken;
  return useQuery({
    queryKey: ['atos', 'itens', filtro],
    queryFn: () => apiClient.get<PaginaDeItens>(`/atos/itens?${query(filtro)}`, { token }),
    enabled: !!token && !!filtro.departamentoId,
  });
}

/** Guias de Transferência ou Termos de Recolhimento já emitidos no departamento. */
export function useAtos(filtro: FiltroDeAtos) {
  const { data: session } = useSession();
  const token = session?.user?.accessToken;
  return useQuery({
    queryKey: ['atos', 'emitidos', filtro],
    queryFn: () => apiClient.get<PaginatedResult<AtoDto>>(`/atos?${query(filtro)}`, { token }),
    enabled: !!token && !!filtro.departamentoId,
  });
}

/** Transfere ou recolhe o lote inteiro, ou nada dele, e devolve a guia ou o termo. */
export function useRegistrarAto() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RegistrarAtoInput) =>
      apiClient.post<AtoDto>('/atos', input, { token: session?.user?.accessToken }),
    onSuccess: () => invalidarAcervo(queryClient),
    onError: (err) => {
      // O que impediu pode ter mudado depois de a lista abrir.
      void queryClient.invalidateQueries({ queryKey: ['atos', 'itens'] });
      toast.error(mensagemDeErro(err, 'Erro ao registrar'));
    },
  });
}
