'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MODO_USO } from '@ged/types';
import type { ModoUso, ModoUsoDto, TrocarModoUsoInput } from '@ged/types';
import { apiClient } from '../lib/api-client';

interface ModoUsoSessionUser {
  modoUso?: ModoUso;
}

/** Modos em que algo (item de menu, coluna, filtro, KPI) aparece; ausente = todos. */
export type ModosPermitidos = ModoUso | readonly ModoUso[] | undefined;

/**
 * Hook único de Modo de uso (RED/GED) na web — espelha a política da API.
 *
 * O modo vem da sessão (`/auth/me` no login; recarregado com `useSession().update({})`
 * após uma troca de modo). Sessões antigas, sem o campo, valem como GED — o modo das
 * instâncias existentes.
 *
 * Uso: `const { isRed, permite } = useModoUso()`; `permite(item.requiredModo)` para
 * filtrar itens declarativos; `isRed`/`isGed` para esconder campos e colunas.
 */
export function useModoUso() {
  const { data: session } = useSession();
  const user = session?.user as ModoUsoSessionUser | undefined;
  const modoUso: ModoUso = user?.modoUso ?? MODO_USO.GED;

  function permite(modos: ModosPermitidos): boolean {
    if (modos == null) return true;
    if (typeof modos === 'string') return modos === modoUso;
    return modos.includes(modoUso);
  }

  return {
    modoUso,
    isRed: modoUso === MODO_USO.RED,
    isGed: modoUso === MODO_USO.GED,
    permite,
  };
}

/**
 * Troca o Modo de uso (`PATCH /modo-uso`). Após a troca recarrega a sessão — de onde
 * `useModoUso` lê o modo — e invalida todas as consultas, já que listas, colunas e KPIs
 * mudam conforme o modo.
 */
export function useTrocarModoUso() {
  const { data: session, update } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (modoUso: ModoUso) =>
      apiClient.patch<ModoUsoDto>('/modo-uso', { modoUso } satisfies TrocarModoUsoInput, {
        token: session?.user?.accessToken,
      }),
    onSuccess: async (atual) => {
      await update({}); // com dados, mesmo vazios: sem eles o next-auth não recarrega o perfil
      void queryClient.invalidateQueries();
      toast.success(`Modo de uso alterado para ${atual.modoUso}.`);
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao trocar o Modo de uso';
      toast.error(message);
    },
  });
}
