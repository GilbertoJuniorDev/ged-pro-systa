'use client';

import { useMemo, useState } from 'react';
import { useUsuarioPermissoes, useAssignPermissao, useRevokePermissao } from '@/hooks/use-usuario-permissoes';
import { Dialog } from '@/components/ui/dialog';
import { PermissoesPorModulo } from './permissoes-por-modulo';

interface ContentProps {
  userId: string;
}

/** As permissões de um usuário. Cada clique grava na hora. */
export function UsuarioPermissoesContent({ userId }: ContentProps) {
  const { data: atribuidas, isLoading, isError } = useUsuarioPermissoes(userId);
  const assign = useAssignPermissao(userId);
  const revoke = useRevokePermissao(userId);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const selected = useMemo(() => new Set(atribuidas?.map((up) => up.permissaoId) ?? []), [atribuidas]);

  function handleToggle(permissaoId: string, checked: boolean) {
    if (pendingId) return;
    setPendingId(permissaoId);
    const { mutate } = checked ? assign : revoke;
    mutate(permissaoId, { onSettled: () => setPendingId(null) });
  }

  if (isLoading) {
    return (
      <div className="space-y-3 py-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-10 rounded-lg bg-border animate-pulse" />
        ))}
      </div>
    );
  }
  if (isError) {
    return (
      <p role="alert" className="text-sm text-danger">
        Não foi possível carregar as permissões deste usuário.
      </p>
    );
  }

  return <PermissoesPorModulo selected={selected} onToggle={handleToggle} pendingId={pendingId} />;
}

interface ModalProps {
  userId: string;
  userName: string;
  onClose: () => void;
}

export function UsuarioPermissoesModal({ userId, userName, onClose }: ModalProps) {
  return (
    <Dialog title="Permissões" description={userName} onClose={onClose}>
      <UsuarioPermissoesContent userId={userId} />
    </Dialog>
  );
}
