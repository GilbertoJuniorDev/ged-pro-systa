'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ConfiguracaoDaAvaliacao } from '@ged/types';
import { mensagemDeErro } from '@/lib/mensagem-de-erro';
import { apiClient } from '../lib/api-client';

const ROTA = '/company/avaliacao';
const CHAVE = ['company', 'avaliacao'] as const;

/** Comissão de avaliação e Edital; sem nada gravado, a API devolve o padrão. */
export function useComissao() {
  const { data: session } = useSession();
  const token = session?.user?.accessToken;
  return useQuery({
    queryKey: CHAVE,
    queryFn: () => apiClient.get<ConfiguracaoDaAvaliacao>(ROTA, { token }),
    enabled: !!token,
  });
}

/** Troca a configuração inteira. */
export function useSalvarComissao() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (configuracao: ConfiguracaoDaAvaliacao) =>
      apiClient.put<ConfiguracaoDaAvaliacao>(ROTA, configuracao, { token: session?.user?.accessToken }),
    onSuccess: (salva) => {
      queryClient.setQueryData<ConfiguracaoDaAvaliacao>(CHAVE, salva);
      toast.success('Comissão de avaliação salva.');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao salvar a Comissão de avaliação')),
  });
}
