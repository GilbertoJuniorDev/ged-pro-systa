'use client';

import { useEffect, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { hasUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { isSettingsPath, pathAfterDepartmentSwitch } from '@/lib/active-department';
import type { SessionDepartment } from '@/lib/active-department';

export interface DepartmentSwitch {
  /** Troca em curso: o departamento de destino. */
  readonly pendingId: string | null;
  /** Troca à espera da confirmação de descarte. */
  readonly awaitingDiscard: SessionDepartment | null;
  readonly request: (department: SessionDepartment) => void;
  readonly confirmDiscard: () => void;
  readonly cancelDiscard: () => void;
}

/**
 * Troca do Departamento ativo. Nas telas de trabalho a troca descarta tudo o que era do
 * departamento anterior: `contentVersion` muda e remonta a tela, e a URL perde filtros, página e
 * item aberto. Com dados digitados, pergunta antes.
 */
export function useDepartmentSwitch(): DepartmentSwitch & {
  readonly contentVersion: number;
  readonly isResetting: boolean;
} {
  const { update } = useSession();
  const { department } = useActiveDepartment();
  const router = useRouter();
  const pathname = usePathname();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [awaitingDiscard, setAwaitingDiscard] = useState<SessionDepartment | null>(null);
  const [isResetting, startReset] = useTransition();
  const activeId = department?.id ?? '';
  const [shownId, setShownId] = useState(activeId);
  const [confirmedId, setConfirmedId] = useState<string | null>(null);
  const [contentVersion, setContentVersion] = useState(0);
  const [isUrlStale, setIsUrlStale] = useState(false);
  const [keptUnder, setKeptUnder] = useState<string | null>(null);

  // Decidido na renderização, não em efeito: a tela antiga nunca chega a consultar o novo
  // departamento com a página e os filtros do anterior.
  if (shownId !== activeId) {
    setShownId(activeId);
    setConfirmedId(null);
    setKeptUnder(null);
    if (activeId !== '' && shownId !== '' && !isSettingsPath(pathname)) {
      // Trocado em outra aba: o que foi digitado aqui não se perde sem aviso.
      if (confirmedId !== activeId && hasUnsavedChanges()) {
        setKeptUnder(department?.nome ?? null);
      } else {
        setContentVersion((version) => version + 1);
        setIsUrlStale(true);
      }
    }
  }

  useEffect(() => {
    if (keptUnder) toast.info(`O Departamento ativo agora é ${keptUnder}, trocado em outra aba.`);
  }, [keptUnder]);

  useEffect(() => {
    if (!isUrlStale) return;
    const { search } = window.location;
    const target = pathAfterDepartmentSwitch(pathname, new URLSearchParams(search));
    setIsUrlStale(false);
    if (target !== pathname + search) startReset(() => router.replace(target));
  }, [isUrlStale, pathname, router]);

  async function apply({ id }: SessionDepartment): Promise<void> {
    setAwaitingDiscard(null);
    setPendingId(id);
    setConfirmedId(id);
    const session = await update({ selectedDepartmentId: id }).catch(() => null);
    if (session?.user?.departamentoAtivo?.id !== id) {
      setConfirmedId(null);
      toast.error('Não foi possível trocar de departamento. Tente novamente.');
    }
    setPendingId(null);
  }

  return {
    contentVersion,
    isResetting: isUrlStale || isResetting,
    pendingId,
    awaitingDiscard,
    request: (target) => {
      if (pendingId !== null || target.id === activeId) return;
      if (!isSettingsPath(pathname) && hasUnsavedChanges()) setAwaitingDiscard(target);
      else void apply(target);
    },
    confirmDiscard: () => {
      if (awaitingDiscard) void apply(awaitingDiscard);
    },
    cancelDiscard: () => setAwaitingDiscard(null),
  };
}
