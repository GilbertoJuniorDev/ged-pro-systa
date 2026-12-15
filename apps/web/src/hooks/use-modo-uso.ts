'use client';

import { useSession } from 'next-auth/react';
import { MODO_USO } from '@ged/types';
import type { ModoUso } from '@ged/types';

interface ModoUsoSessionUser {
  modoUso?: ModoUso;
}

/** Modos em que algo (item de menu, coluna, filtro, KPI) aparece; ausente = todos. */
export type ModosPermitidos = ModoUso | readonly ModoUso[] | undefined;

/**
 * Hook único de Modo de uso (RED/GED) na web — espelha a política da API.
 *
 * O modo vem da sessão (`/auth/me` no login; recarregado com `useSession().update()`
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
