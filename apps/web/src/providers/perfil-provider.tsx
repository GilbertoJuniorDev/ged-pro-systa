'use client';

import { useEffect, useLayoutEffect, type ReactNode } from 'react';
import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import type { MeResponseDto } from '@ged/types';
import { PerfilContext } from '@/hooks/use-perfil';
import { setActiveDepartmentId } from '@/lib/active-department-header';
import { setDepartmentRefusedHandler } from '@/lib/api-client';
import { fetchPerfil } from '@/lib/perfil';
import { retryUnlessRefused } from '@/lib/query-retry';
import { isSessionBehind } from '@/lib/session-profile';

/** Somados, menos de um minuto: é o prazo para uma mudança de perfil aparecer nas telas. */
const RELER_A_CADA_MS = 45_000;
const VALE_POR_MS = 10_000;

/** O acesso à API venceu. Quem o renova é a sessão: repetir a leitura com o mesmo não adianta. */
const acessoVencido = (error: Error | null): boolean =>
  error !== null && 'statusCode' in error && error.statusCode === 401;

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
  const departamentoAtivoId = user?.departamentoAtivo?.id;
  // Antes dos efeitos das telas, que são os que buscam: nenhum pedido sai com o departamento anterior.
  useLayoutEffect(() => {
    setActiveDepartmentId(departamentoAtivoId);
    return () => setActiveDepartmentId(undefined);
  }, [departamentoAtivoId]);
  const { data, dataUpdatedAt, error, isError, refetch } = useQuery({
    // Sob 'departments': quem grava um departamento já relê esta consulta também.
    queryKey: ['departments', 'mine', user?.id],
    queryFn: ({ signal }) => fetchPerfil(user?.accessToken, signal),
    enabled: !!user?.accessToken,
    initialData: inicial ?? undefined,
    staleTime: VALE_POR_MS,
    refetchInterval: RELER_A_CADA_MS,
    retry: (failureCount, falha) => !acessoVencido(falha) && retryUnlessRefused(failureCount, falha),
  });

  useEffect(() => {
    // O perfil mudou desde a última leitura: sem esperar pela próxima, a pessoa vai escolher outro.
    setDepartmentRefusedHandler(() => void refetch());
    return () => setDepartmentRefusedHandler(null);
  }, [refetch]);

  const behind = user !== undefined && data !== undefined && isSessionBehind(user, data);
  useEffect(() => {
    // Uma tentativa por leitura: se a sessão não conseguir reler, espera a próxima.
    if (behind) void update({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [behind, dataUpdatedAt]);

  const accessToken = user?.accessToken;
  useEffect(() => {
    // A sessão foi renovada: a leitura que o acesso vencido impediu não espera a próxima.
    if (acessoVencido(error)) void refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  async function tentarDeNovo(): Promise<void> {
    const { error: falha } = await refetch();
    // Só porque a pessoa pediu: sozinha, a tela parada não prolonga a sessão.
    if (acessoVencido(falha)) await update({});
  }

  return (
    <PerfilContext.Provider value={{ perfil: data ?? null, falhou: isError && data === undefined, tentarDeNovo: () => void tentarDeNovo() }}>
      {children}
    </PerfilContext.Provider>
  );
}
