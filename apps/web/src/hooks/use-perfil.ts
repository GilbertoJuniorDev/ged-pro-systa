'use client';

import { createContext, useContext } from 'react';
import type { MeResponseDto } from '@ged/types';

export interface PerfilAtual {
  /** Nulo enquanto carrega, ou se não foi possível ler. */
  readonly perfil: MeResponseDto | null;
  readonly falhou: boolean;
  readonly tentarDeNovo: () => void;
}

export const PerfilContext = createContext<PerfilAtual>({
  perfil: null,
  falhou: false,
  tentarDeNovo: () => undefined,
});

/**
 * O perfil do usuário (`GET /auth/me`): os departamentos em que a pessoa pode trabalhar e o que pode
 * em cada um. É a mesma cópia para todas as telas, e quem a mantém em dia é o `PerfilProvider`. Para
 * decidir se uma ação aparece, use `usePermissions`.
 */
export const usePerfil = (): PerfilAtual => useContext(PerfilContext);
