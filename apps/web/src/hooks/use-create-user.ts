'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import type { PerfisDoUsuarioInput, UserDto } from '@ged/types';

interface CreateUserPayload extends PerfisDoUsuarioInput {
  readonly name: string;
  readonly email: string;
  readonly password: string;
  readonly pessoaFisica: {
    readonly nome: string;
    readonly sobrenome: string;
    readonly cpf: string | null;
  };
}

export function useCreateUser() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateUserPayload) =>
      apiClient.post<UserDto>('/users', payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Usuário criado com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao criar usuário';
      toast.error(message);
    },
  });
}
