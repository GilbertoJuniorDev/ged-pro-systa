'use client';

import { useMemo, useState } from 'react';
import { useUsuarioPermissoes, useAssignPermissao, useRevokePermissao } from '@/hooks/use-usuario-permissoes';
import { usePermissionsManagement } from '@/hooks/use-permission-management';
import { useModules } from '@/hooks/use-modules';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { permissionLabel } from '@/lib/permission-labels';

interface ContentProps {
  userId: string;
}

export function UsuarioPermissoesContent({ userId }: ContentProps) {
  const { data: atribuidas, isLoading } = useUsuarioPermissoes(userId);
  const { data: todasPermissoes } = usePermissionsManagement();
  const { data: modulosRaw } = useModules();
  const assign = useAssignPermissao(userId);
  const revoke = useRevokePermissao(userId);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const modulos = useMemo(
    () => (modulosRaw ?? []).filter((m) => m.isActive).sort((a, b) => a.ordem - b.ordem),
    [modulosRaw],
  );

  const permissoesPorModulo = useMemo(() => {
    const permissoes = todasPermissoes ?? [];
    const map = new Map<string | null, typeof permissoes>();
    for (const p of permissoes) {
      const key = p.moduloId ?? null;
      const existing = map.get(key) ?? [];
      existing.push(p);
      map.set(key, existing);
    }
    return map;
  }, [todasPermissoes]);

  const atribuidasSet = useMemo(
    () => new Set(atribuidas?.map((up) => up.permissaoId) ?? []),
    [atribuidas],
  );

  function handleToggle(permissaoId: string, isAssigned: boolean) {
    if (pendingId) return;
    setPendingId(permissaoId);
    if (isAssigned) {
      revoke.mutate(permissaoId, { onSettled: () => setPendingId(null) });
    } else {
      assign.mutate(permissaoId, { onSettled: () => setPendingId(null) });
    }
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

  const renderPermissoesList = (permissoes: NonNullable<typeof todasPermissoes>) => (
    <div className="px-4 py-3">
      {permissoes.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">Nenhuma permissão cadastrada neste módulo.</p>
      ) : (
        <div className="grid grid-cols-1 gap-2">
          {permissoes.map((permissao) => {
            const isAssigned = atribuidasSet.has(permissao.id);
            const isPending = pendingId === permissao.id;
            const { label, description } = permissionLabel(permissao.nome, permissao.descricao);
            return (
              <label
                key={permissao.id}
                className={`flex items-start gap-3 cursor-pointer group ${isPending ? 'opacity-50' : ''}`}
              >
                <Checkbox
                  className="mt-0.5"
                  checked={isAssigned}
                  disabled={isPending || !!pendingId}
                  onChange={() => handleToggle(permissao.id, isAssigned)}
                />
                <div className="min-w-0">
                  <span className="text-sm text-foreground group-hover:text-foreground transition-colors leading-tight block">
                    {label}
                  </span>
                  <span className="text-xs text-muted-foreground leading-tight block mt-0.5">
                    {description}
                  </span>
                </div>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      {modulos.map((modulo) => {
        const permissoes = permissoesPorModulo.get(modulo.id) ?? [];
        return (
          <div
            key={modulo.id}
            className="rounded-lg border border-border bg-foreground/5 overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3 bg-background border-b border-border">
              {modulo.icone && (
                <span className="text-base leading-none">{modulo.icone}</span>
              )}
              <span className="text-sm font-medium text-foreground">{modulo.nome}</span>
            </div>
            {renderPermissoesList(permissoes)}
          </div>
        );
      })}

      {/* Permissões sem módulo */}
      {(permissoesPorModulo.get(null) ?? []).length > 0 && (
        <div className="rounded-lg border border-border bg-foreground/5 overflow-hidden">
          <div className="flex items-center gap-3 px-4 py-3 bg-background border-b border-border">
            <span className="text-sm font-medium text-muted-foreground italic">Sem módulo</span>
          </div>
          {renderPermissoesList(permissoesPorModulo.get(null) ?? [])}
        </div>
      )}

      {modulos.length === 0 && (todasPermissoes ?? []).length === 0 && (
        <p className="text-muted-foreground text-sm text-center py-6">
          Nenhuma permissão cadastrada.
        </p>
      )}
    </div>
  );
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
