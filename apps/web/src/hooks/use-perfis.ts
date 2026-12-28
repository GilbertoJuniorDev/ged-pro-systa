'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AlterarPerfilInput,
  ConcessaoDto,
  CriarPerfilInput,
  EdicaoDePerfisDto,
  PerfilDto,
} from '@ged/types';
import { apiClient } from '../lib/api-client';

/** Todos os perfis, da empresa e do departamento, por nome. */
export function usePerfis() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['perfis'],
    queryFn: () => apiClient.get<PerfilDto[]>('/perfis', { token: session?.user?.accessToken }),
    enabled: !!session?.user?.accessToken,
  });
}

/** Quais perfis a pessoa conectada pode dar ou retirar, e o que falta a ela para os demais. */
export function useConcessao() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['perfis', 'concessao'],
    queryFn: () => apiClient.get<ConcessaoDto>('/perfis/concessao', { token: session?.user?.accessToken }),
    enabled: !!session?.user?.accessToken,
  });
}

/** Quais perfis a pessoa conectada pode alterar ou remover, e por que não os demais. */
export function useEdicaoDePerfis() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['perfis', 'edicao'],
    queryFn: () => apiClient.get<EdicaoDePerfisDto>('/perfis/edicao', { token: session?.user?.accessToken }),
    enabled: !!session?.user?.accessToken,
  });
}

/** Uma recusa também relê: a tela mostrava algo que outra pessoa acabou de mudar. */
function useGravarPerfil<T>(gravar: (pedido: T, token: string | undefined) => Promise<unknown>, sucesso: string) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (pedido: T) => gravar(pedido, session?.user?.accessToken),
    onSuccess: () => {
      toast.success(sucesso);
      // O nome do perfil aparece junto de cada pessoa.
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Erro ao gravar o perfil'),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['perfis'] });
    },
  });
}

export const useCriarPerfil = () =>
  useGravarPerfil((pedido: CriarPerfilInput, token) => apiClient.post('/perfis', pedido, { token }), 'Perfil criado.');

export const useAlterarPerfil = () =>
  useGravarPerfil(
    ({ id, mudancas }: { readonly id: string; readonly mudancas: AlterarPerfilInput }, token) =>
      apiClient.patch(`/perfis/${id}`, mudancas, { token }),
    'Perfil alterado.',
  );

export const useRemoverPerfil = () =>
  useGravarPerfil((id: string, token) => apiClient.delete(`/perfis/${id}`, { token }), 'Perfil removido.');
