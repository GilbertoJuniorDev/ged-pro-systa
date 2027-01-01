'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ExecutarListagemInput,
  ListagemDto,
  ListagemResumoDto,
  MontarListagemInput,
  PaginaDeItens,
  PaginatedResult,
  RecusarListagemInput,
} from '@ged/types';
import { mensagemDeErro } from '@/lib/mensagem-de-erro';
import { apiClient } from '../lib/api-client';
import { invalidarAcervo } from './invalidar-acervo';

interface Filtro {
  /** Sem ele, não há consulta: a API o exige. */
  readonly departamentoId: string | undefined;
  readonly page: number;
  readonly limit: number;
}

const query = ({ departamentoId, page, limit }: Filtro): string =>
  new URLSearchParams({ departamentoId: departamentoId ?? '', page: String(page), limit: String(limit) }).toString();

/** Itens avaliados para Eliminação, com o prazo cumprido e fora de outra Listagem em andamento. */
export function useItensParaEliminar(filtro: Filtro) {
  const { data: session } = useSession();
  const token = session?.user?.accessToken;
  return useQuery({
    queryKey: ['eliminacao', 'itens', filtro],
    queryFn: () => apiClient.get<PaginaDeItens>(`/eliminacao/itens?${query(filtro)}`, { token }),
    enabled: !!token && !!filtro.departamentoId,
  });
}

export function useListagens(filtro: Filtro) {
  const { data: session } = useSession();
  const token = session?.user?.accessToken;
  return useQuery({
    queryKey: ['eliminacao', 'listagens', filtro],
    queryFn: () =>
      apiClient.get<PaginatedResult<ListagemResumoDto>>(`/eliminacao/listagens?${query(filtro)}`, { token }),
    enabled: !!token && !!filtro.departamentoId,
  });
}

export function useListagem(id: string) {
  const { data: session } = useSession();
  const token = session?.user?.accessToken;
  return useQuery({
    queryKey: ['eliminacao', 'detail', id],
    queryFn: () => apiClient.get<ListagemDto>(`/eliminacao/listagens/${id}`, { token }),
    enabled: !!token,
  });
}

export function useMontarListagem() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MontarListagemInput) =>
      apiClient.post<Pick<ListagemResumoDto, 'id' | 'numero'>>('/eliminacao/listagens', input, {
        token: session?.user?.accessToken,
      }),
    onSuccess: ({ numero }) => {
      invalidarAcervo(queryClient);
      toast.success(`Listagem ${numero} montada`);
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao montar a Listagem')),
  });
}

/** O que se faz em uma Listagem aberta. A execução mostra a falha na própria janela. */
export type AtoNaListagem =
  | { readonly ato: 'aprovar' | 'edital' | 'cancelar'; readonly corpo?: undefined }
  | { readonly ato: 'recusar'; readonly corpo: RecusarListagemInput }
  | { readonly ato: 'executar'; readonly corpo: ExecutarListagemInput };

const FEITO: Readonly<Record<AtoNaListagem['ato'], string>> = {
  aprovar: 'Listagem aprovada',
  recusar: 'Listagem recusada',
  edital: 'Edital de ciência publicado',
  executar: 'Eliminação executada',
  cancelar: 'Listagem cancelada',
};

export function useAgirNaListagem(id: string) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ato, corpo }: AtoNaListagem) =>
      apiClient.post<unknown>(`/eliminacao/listagens/${id}/${ato}`, corpo, { token: session?.user?.accessToken }),
    onSuccess: (_data, { ato }) => {
      invalidarAcervo(queryClient);
      toast.success(FEITO[ato]);
    },
    onError: (err, { ato }) => {
      // Outra pessoa pode ter agido antes: a Listagem volta com o estado e as ações de agora.
      void queryClient.invalidateQueries({ queryKey: ['eliminacao'] });
      if (ato !== 'executar') toast.error(mensagemDeErro(err, 'Erro ao registrar'));
    },
  });
}
