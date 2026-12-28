'use client';

import { useEffect, type ReactNode } from 'react';
import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import type { MeResponseDto } from '@ged/types';
import { PerfilContext } from '@/hooks/use-perfil';
import { fetchPerfil } from '@/lib/perfil';
import { isSessionBehind } from '@/lib/session-profile';

/** Somados, menos de um minuto: é o prazo para uma mudança de perfil aparecer nas telas. */
const RELER_A_CADA_MS = 45_000;
const VALE_POR_MS = 10_000;

interface PerfilProviderProps {
  /** O perfil que o servidor leu ao abrir a página; nulo se a API não respondeu a tempo. */
  readonly inicial: MeResponseDto | null;
  readonly children: ReactNode;
}

/**
 * Mantém em dia o perfil do usuário, com a tela parada ou não. O que a sessão também guarda dele
 * (o departamento escolhido, as permissões da empresa) é relido por ela assim que muda, para o menu
 * e o middleware dizerem o mesmo que as telas.
 */
export function PerfilProvider({ inicial, children }: PerfilProviderProps) {
  const { data: session, update } = useSession();
  const user = session?.user;
  const { data, dataUpdatedAt, error, isError, refetch } = useQuery({
    // Sob 'departments': quem grava um departamento já relê esta consulta também.
    queryKey: ['departments', 'mine', user?.id],
    queryFn: ({ signal }) => fetchPerfil(user?.accessToken, signal),
    enabled: !!user?.accessToken,
    initialData: inicial ?? undefined,
    staleTime: VALE_POR_MS,
    refetchInterval: RELER_A_CADA_MS,
  });

  const behind = user !== undefined && data !== undefined && isSessionBehind(user, data);
  useEffect(() => {
    // Uma tentativa por leitura: se a sessão não conseguir reler, espera a próxima.
    if (behind) void update({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [behind, dataUpdatedAt]);

  function tentarDeNovo(): void {
    // Acesso vencido: quem o renova é a sessão, e só porque a pessoa pediu. A leitura repetida já o usa.
    if (error && 'statusCode' in error && error.statusCode === 401) void update({});
    void refetch();
  }

  return (
    <PerfilContext.Provider value={{ perfil: data ?? null, falhou: isError && data === undefined, tentarDeNovo }}>
      {children}
    </PerfilContext.Provider>
  );
}
