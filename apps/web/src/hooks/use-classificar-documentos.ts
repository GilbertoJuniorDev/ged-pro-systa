'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import type {
  ClassificacaoEmLoteResult,
  ClassificarDocumentosInput,
  DocumentDto,
  DossieDto,
  PaginatedResult,
} from '../types';

const FILA_KEY = 'classificar-documentos';

export interface FiltroFila {
  departamentoId?: string;
  page?: number;
  limit?: number;
}

export interface FiltroFilaDocumentos extends FiltroFila {
  /** Junto com `departamentoId`: traz também os Documentos sem departamento. */
  incluirSemDepartamento?: boolean;
}

function query(filtro: FiltroFilaDocumentos): string {
  const params = new URLSearchParams();
  if (filtro.departamentoId) params.set('departamentoId', filtro.departamentoId);
  if (filtro.incluirSemDepartamento) params.set('incluirSemDepartamento', 'true');
  if (filtro.page) params.set('page', String(filtro.page));
  if (filtro.limit) params.set('limit', String(filtro.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/** Dossiês sem Classe — fila Classificar documentos (só GED). */
export function useFilaDossies(filtro: FiltroFila = {}) {
  const { data: session } = useSession();
  return useQuery({
    queryKey: [FILA_KEY, 'dossies', filtro],
    queryFn: () =>
      apiClient.get<PaginatedResult<DossieDto>>(`/classificar-documentos/dossies${query(filtro)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken,
  });
}

/** Documentos avulsos sem Classe — fila Classificar documentos (só GED). */
export function useFilaDocumentos(filtro: FiltroFilaDocumentos = {}) {
  const { data: session } = useSession();
  return useQuery({
    queryKey: [FILA_KEY, 'documentos', filtro],
    queryFn: () =>
      apiClient.get<PaginatedResult<DocumentDto>>(
        `/classificar-documentos/documentos${query(filtro)}`,
        { token: session?.user?.accessToken },
      ),
    enabled: !!session?.user?.accessToken,
  });
}

function rotuloResultado({ dossiesClassificados, documentosClassificados }: ClassificacaoEmLoteResult): string {
  const total = dossiesClassificados + documentosClassificados;
  return total === 1 ? '1 item classificado' : `${total} itens classificados`;
}

export function useClassificarEmLote() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ClassificarDocumentosInput) =>
      apiClient.post<ClassificacaoEmLoteResult>('/classificar-documentos', input, {
        token: session?.user?.accessToken,
      }),
    onSuccess: (resultado) => {
      void queryClient.invalidateQueries({ queryKey: [FILA_KEY] });
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      void queryClient.invalidateQueries({ queryKey: ['dossies'] });
      toast.success(rotuloResultado(resultado));
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Erro ao classificar documentos');
    },
  });
}
