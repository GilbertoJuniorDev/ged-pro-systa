'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AbaAvaliacao, AvaliarInput, EnviarParaAvaliacaoInput, PaginaDeItens } from '@ged/types';
import { mensagemDeErro } from '@/lib/mensagem-de-erro';
import { quantos } from '@/lib/quantos';
import { apiClient } from '../lib/api-client';
import { invalidarAcervo } from './invalidar-acervo';

interface FiltroDaAvaliacao {
  /** Sem ele, não há consulta: a API o exige. */
  readonly departamentoId: string | undefined;
  readonly aba: AbaAvaliacao;
  readonly page: number;
  readonly limit: number;
}

/** Itens que cumpriram o prazo da Fase Intermediária, ou enviados pelo Acervo, à espera de decisão. */
export function useItensDaAvaliacao({ departamentoId, aba, page, limit }: FiltroDaAvaliacao) {
  const { data: session } = useSession();
  const token = session?.user?.accessToken;
  return useQuery({
    queryKey: ['avaliacao', { departamentoId, aba, page, limit }],
    queryFn: () =>
      apiClient.get<PaginaDeItens>(
        `/avaliacao?${new URLSearchParams({ departamentoId: departamentoId ?? '', aba, page: String(page), limit: String(limit) })}`,
        { token },
      ),
    enabled: !!token && !!departamentoId,
  });
}

export function useAvaliar() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AvaliarInput) =>
      apiClient.post<unknown>('/avaliacao', input, { token: session?.user?.accessToken }),
    onSuccess: (_data, { itens }) => {
      invalidarAcervo(queryClient);
      toast.success(`Decisão registrada para ${quantos(itens.length, 'item', 'itens')}`);
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao registrar a decisão')),
  });
}

/** Do Acervo: um Documento com a Validade vencida, para alguém decidir o que fazer com ele. */
export function useEnviarParaAvaliacao() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: EnviarParaAvaliacaoInput) =>
      apiClient.post<unknown>('/avaliacao/envios', input, { token: session?.user?.accessToken }),
    onSuccess: () => {
      invalidarAcervo(queryClient);
      toast.success('Documento enviado para avaliação');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao enviar para avaliação')),
  });
}

/** Manter como está: o Documento sai de "Enviados para avaliação", e nada mais muda nele. */
export function useManterComoEsta() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) =>
      apiClient.delete<unknown>(`/avaliacao/envios/${documentId}`, { token: session?.user?.accessToken }),
    onSuccess: () => {
      invalidarAcervo(queryClient);
      toast.success('O documento foi mantido como está');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao manter o documento')),
  });
}
