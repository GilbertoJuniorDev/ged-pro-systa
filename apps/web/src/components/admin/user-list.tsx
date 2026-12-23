'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import {
  CircleCheck,
  CircleOff,
  Pencil,
  Plus,
  ShieldCheck,
  SquareArrowOutUpRight,
  Trash2,
  Users,
} from 'lucide-react';
import type { UserDto } from '@/types';
import { useDepartments } from '@/hooks/use-departments';
import { useUsers, useToggleUserActive, useDeleteUser } from '@/hooks/use-users';
import { ROLE_LABELS } from '@/lib/role-labels';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { MenuAction } from '@/components/ui/action-menu';
import { ListTable } from '@/components/ui/list-table';
import { AtivoBadge } from './ativo-badge';
import { DepartamentosDoUsuario } from './departamentos-do-usuario';
import { EditUserDialog } from './edit-user-dialog';
import { UsuarioPermissoesModal } from './usuario-permissoes/usuario-permissoes-modal';

const ROLE_COLORS: Record<string, string> = {
  ADMIN: 'bg-primary-soft text-primary ring-1 ring-ring/30',
  VIEWER: 'bg-foreground/10 text-foreground ring-1 ring-border',
  SUPER_ADMIN: 'bg-info/10 text-info ring-1 ring-info/40',
};

function UserInitials({ name }: { name: string }) {
  const initials = name
    .split(' ')
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();

  return (
    <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary ring-1 ring-ring/30">
      {initials}
    </span>
  );
}

export function UserList() {
  const { data: session } = useSession();
  const { data: users, isError } = useUsers();
  const { data: departamentos } = useDepartments();
  const { mutateAsync: toggleActive } = useToggleUserActive();
  const deleteUser = useDeleteUser();

  const [editingUser, setEditingUser] = useState<UserDto | null>(null);
  const [deletingUser, setDeletingUser] = useState<UserDto | null>(null);
  const [permissoesUser, setPermissoesUser] = useState<UserDto | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const currentUserId = session?.user?.id;

  const handleToggleActive = async (user: UserDto) => {
    setTogglingId(user.id);
    try {
      await toggleActive({ id: user.id, isActive: !user.isActive });
    } finally {
      setTogglingId(null);
    }
  };

  function acoes(user: UserDto): readonly MenuAction[] {
    const isSelf = user.id === currentUserId;
    const proprio = (verbo: string) => (isSelf ? `Você não pode ${verbo} o próprio usuário.` : undefined);
    return [
      { label: 'Ver detalhes', icon: SquareArrowOutUpRight, href: `/admin/users/${user.id}` },
      { label: 'Gerenciar permissões', icon: ShieldCheck, onSelect: () => setPermissoesUser(user) },
      {
        label: 'Editar usuário',
        icon: Pencil,
        onSelect: () => setEditingUser(user),
      },
      {
        label: user.isActive ? 'Desativar usuário' : 'Ativar usuário',
        icon: user.isActive ? CircleOff : CircleCheck,
        disabledReason:
          togglingId === user.id ? 'Alteração em andamento…' : proprio(user.isActive ? 'desativar' : 'ativar'),
        onSelect: () => void handleToggleActive(user),
      },
      {
        label: 'Excluir usuário',
        icon: Trash2,
        tone: 'danger',
        disabledReason: proprio('excluir'),
        onSelect: () => setDeletingUser(user),
      },
    ];
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">Usuários do sistema</h3>
          {users && <p className="mt-0.5 text-xs text-muted-foreground">{users.length} {users.length === 1 ? 'usuário cadastrado' : 'usuários cadastrados'}</p>}
        </div>
        <Link
          href="/admin/users/new"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-pill bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <Plus className="size-4" aria-hidden="true" />
          Novo Usuário
        </Link>
      </div>

      <ListTable
        label="Usuários do sistema"
        columns={[
          {
            header: 'Usuário',
            cell: (user) => (
              <div className="flex items-center gap-3">
                <UserInitials name={user.name} />
                <div className="min-w-0">
                  <p>
                    {user.name}
                    {user.id === currentUserId && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">(você)</span>
                    )}
                  </p>
                  <p className="text-xs font-normal text-muted-foreground">{user.email}</p>
                </div>
              </div>
            ),
          },
          {
            header: 'Função',
            cell: (user) => (
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${ROLE_COLORS[user.role] ?? ROLE_COLORS.VIEWER}`}
              >
                {ROLE_LABELS[user.role] ?? user.role}
              </span>
            ),
          },
          {
            header: 'Departamentos',
            cell: (user) => <DepartamentosDoUsuario user={user} departamentos={departamentos} />,
          },
          {
            header: 'Status',
            cell: (user) =>
              togglingId === user.id ? 'Alterando…' : <AtivoBadge isActive={user.isActive} />,
          },
        ]}
        rows={users}
        rowKey={(user) => user.id}
        rowLabel={(user) => user.name}
        error={isError && 'Erro ao carregar usuários.'}
        empty={{
          icon: <Users className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: 'Nenhum usuário cadastrado.',
        }}
        actions={acoes}
      />

      {editingUser && (
        <EditUserDialog user={editingUser} onClose={() => setEditingUser(null)} />
      )}

      {permissoesUser && (
        <UsuarioPermissoesModal
          userId={permissoesUser.id}
          userName={permissoesUser.name}
          onClose={() => setPermissoesUser(null)}
        />
      )}

      {deletingUser && (
        <ConfirmDialog
          title="Excluir usuário"
          description={
            <>
              Tem certeza que deseja excluir{' '}
              <span className="font-medium text-foreground">{deletingUser.name}</span>? Esta ação não
              pode ser desfeita.
            </>
          }
          confirmLabel="Excluir"
          pendingLabel="Excluindo…"
          tone="danger"
          isPending={deleteUser.isPending}
          onConfirm={() => deleteUser.mutate(deletingUser.id, { onSuccess: () => setDeletingUser(null) })}
          onCancel={() => setDeletingUser(null)}
        />
      )}
    </>
  );
}
