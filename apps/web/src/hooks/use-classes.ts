'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import { recusaNoRed } from '../lib/recusas-de-classe';
import type {
  ClasseDto,
  PublishTemporalidadeInput,
  TemporalidadeDto,
  UpsertClasseInput,
} from '../types';
import { useModoUso } from './use-modo-uso';

export type UpdateClassePayload = Partial<UpsertClasseInput>;

function mensagemDeErro(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

/** Avisos das ações sobre uma Classe; no RED ela se chama categoria, também nas recusas da API. */
function useAvisosDeClasse() {
  const { isRed } = useModoUso();
  const nome = isRed ? 'categoria' : 'Classe';

  return {
    sucesso: (ato: 'criada' | 'atualizada' | 'removida') =>
      toast.success(`${isRed ? 'Categoria' : 'Classe'} ${ato} com sucesso!`),
    erro: (err: unknown, ato: 'criar' | 'atualizar' | 'remover') => {
      const padrao = `Erro ao ${ato} ${nome}`;
      toast.error(isRed ? recusaNoRed(err, padrao) : mensagemDeErro(err, padrao));
    },
  };
}

export function useClasses() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['classes'],
    queryFn: () => apiClient.get<ClasseDto[]>('/classes', { token: session?.user?.accessToken }),
    enabled: !!session?.user?.accessToken,
  });
}

export function useCreateClasse() {
  const { data: session } = useSession();
  const avisos = useAvisosDeClasse();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: UpsertClasseInput) =>
      apiClient.post<ClasseDto>('/classes', payload, { token: session?.user?.accessToken }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['classes'] });
      avisos.sucesso('criada');
    },
    onError: (err) => avisos.erro(err, 'criar'),
  });
}

export function useUpdateClasse() {
  const { data: session } = useSession();
  const avisos = useAvisosDeClasse();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateClassePayload }) =>
      apiClient.patch<ClasseDto>(`/classes/${id}`, payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['classes'] });
      // As listas de documentos e o gráfico do Dashboard trazem o código e o nome da Classe.
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      avisos.sucesso('atualizada');
    },
    onError: (err) => avisos.erro(err, 'atualizar'),
  });
}

export function useDeleteClasse() {
  const { data: session } = useSession();
  const avisos = useAvisosDeClasse();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.delete<void>(`/classes/${id}`, { token: session?.user?.accessToken }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['classes'] });
      avisos.sucesso('removida');
    },
    onError: (err) => avisos.erro(err, 'remover'),
  });
}

/** A versão vigente de cada Classe que tem Temporalidade, por `classeId`. Só existe no GED. */
export function useTemporalidadesVigentes() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['classes', 'temporalidades-vigentes'],
    queryFn: () =>
      apiClient.get<TemporalidadeDto[]>('/classes/temporalidades-vigentes', {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken,
  });
}

export function useTemporalidades(classeId: string | null) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['classes', classeId, 'temporalidades'],
    queryFn: () =>
      apiClient.get<TemporalidadeDto[]>(`/classes/${classeId ?? ''}/temporalidades`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!classeId && !!session?.user?.accessToken,
  });
}

export function usePublishTemporalidade() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ classeId, payload }: { classeId: string; payload: PublishTemporalidadeInput }) =>
      apiClient.post<TemporalidadeDto>(`/classes/${classeId}/temporalidades`, payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: (_data, { classeId }) => {
      void queryClient.invalidateQueries({ queryKey: ['classes', classeId, 'temporalidades'] });
      void queryClient.invalidateQueries({ queryKey: ['classes', 'temporalidades-vigentes'] });
      toast.success('Nova versão da Temporalidade publicada!');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao publicar Temporalidade')),
  });
}
