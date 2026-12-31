'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { quantos } from '@/lib/quantos';
import { apiClient, ApiError } from '../lib/api-client';
import type {
  ClassificacaoEmLoteResult,
  ClassificarDocumentosInput,
  DocumentoNaFilaDto,
  DossieNaFilaDto,
  ItemNaoClassificado,
  PaginatedResult,
} from '../types';
import { invalidarAcervo } from './invalidar-acervo';

const FILA_KEY = 'classificar-documentos';

export interface FiltroFila {
  /** Sem ele, não há consulta: a API o exige. */
  departamentoId: string | undefined;
  page?: number;
  limit?: number;
}

export interface FiltroFilaDocumentos extends FiltroFila {
  /** Traz também os Documentos sem departamento. */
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
export function useFilaDossies(filtro: FiltroFila) {
  const { data: session } = useSession();
  return useQuery({
    queryKey: [FILA_KEY, 'dossies', filtro],
    queryFn: () =>
      apiClient.get<PaginatedResult<DossieNaFilaDto>>(`/classificar-documentos/dossies${query(filtro)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken && !!filtro.departamentoId,
  });
}

/** Documentos avulsos sem Classe — fila Classificar documentos (só GED). */
export function useFilaDocumentos(filtro: FiltroFilaDocumentos) {
  const { data: session } = useSession();
  return useQuery({
    queryKey: [FILA_KEY, 'documentos', filtro],
    queryFn: () =>
      apiClient.get<PaginatedResult<DocumentoNaFilaDto>>(
        `/classificar-documentos/documentos${query(filtro)}`,
        { token: session?.user?.accessToken },
      ),
    enabled: !!session?.user?.accessToken && !!filtro.departamentoId,
  });
}

/** "1 dossiê e 2 documentos"; o que for zero não aparece. */
export function contarItens(dossies: number, documentos: number): string {
  return [
    dossies > 0 && quantos(dossies, 'dossiê', 'dossiês'),
    documentos > 0 && quantos(documentos, 'documento', 'documentos'),
  ]
    .filter(Boolean)
    .join(' e ');
}

function rotuloResultado({ dossiesClassificados, documentosClassificados }: ClassificacaoEmLoteResult): string {
  const plural = dossiesClassificados + documentosClassificados !== 1;
  return `${contarItens(dossiesClassificados, documentosClassificados)} classificado${plural ? 's' : ''}`;
}

/** Os itens de um lote em que nenhum pôde ser classificado. Vazio se o erro foi outro (Classe indisponível, rede). */
export function itensNaoClassificados(error: unknown): readonly ItemNaoClassificado[] {
  if (!(error instanceof ApiError)) return [];
  const details = error.details as { itensNaoClassificados?: unknown } | null | undefined;
  return Array.isArray(details?.itensNaoClassificados) ? details.itensNaoClassificados : [];
}

/**
 * O que não pode ser classificado fica de fora, em `itensNaoClassificados`; o resto é gravado.
 * Com `erroNaTela`, quem chama mostra a falha, em vez do aviso (toast).
 */
export function useClassificarEmLote({ erroNaTela = false }: { erroNaTela?: boolean } = {}) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ClassificarDocumentosInput) =>
      apiClient.post<ClassificacaoEmLoteResult>('/classificar-documentos', input, {
        token: session?.user?.accessToken,
      }),
    onSuccess: (resultado) => {
      invalidarAcervo(queryClient);
      toast.success(rotuloResultado(resultado));
    },
    onError: (err) => {
      // O que impediu pode ter mudado depois de a fila abrir: ela volta com os motivos de agora.
      void queryClient.invalidateQueries({ queryKey: [FILA_KEY] });
      if (!erroNaTela) {
        toast.error(err instanceof Error ? err.message : 'Erro ao classificar documentos');
      }
    },
  });
}
