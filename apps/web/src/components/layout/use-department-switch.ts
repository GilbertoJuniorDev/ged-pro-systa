'use client';

import { useLayoutEffect, useRef, useState, useTransition } from 'react';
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
  const [contentVersion, setContentVersion] = useState(0);
  const shownId = useRef(activeId);
  const canDiscard = useRef(false);

  useLayoutEffect(() => {
    if (shownId.current === activeId) return;
    const isFirstChoice = shownId.current === '';
    shownId.current = activeId;
    const discard = canDiscard.current;
    canDiscard.current = false;
    if (activeId === '' || isFirstChoice || isSettingsPath(pathname)) return;

    // Trocado em outra aba: o que foi digitado aqui não se perde sem aviso.
    if (!discard && hasUnsavedChanges()) {
      toast.info(`O Departamento ativo agora é ${department?.nome}, trocado em outra aba.`);
      return;
    }
    setContentVersion((version) => version + 1);
    const search = new URLSearchParams(window.location.search);
    const target = pathAfterDepartmentSwitch(pathname, search);
    if (target !== pathname + window.location.search) startReset(() => router.replace(target));
  }, [activeId, department?.nome, pathname, router]);

  async function apply({ id }: SessionDepartment): Promise<void> {
    setAwaitingDiscard(null);
    setPendingId(id);
    canDiscard.current = true;
    const session = await update({ selectedDepartmentId: id }).catch(() => null);
    if (session?.user?.selectedDepartmentId !== id) {
      canDiscard.current = false;
      toast.error('Não foi possível trocar de departamento. Tente novamente.');
    }
    setPendingId(null);
  }

  return {
    contentVersion,
    isResetting,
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
