'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import {
  CircleCheck,
  CircleOff,
  Mail,
  Pencil,
  Plus,
  SquareArrowOutUpRight,
  Trash2,
  Users,
} from 'lucide-react';
import type { AcaoNaConta } from '@ged/types';
import type { UserDto } from '@/types';
import { useDepartments } from '@/hooks/use-departments';
import { useModoUso } from '@/hooks/use-modo-uso';
import { useConcessao, usePerfis } from '@/hooks/use-perfis';
import { useUsers, useToggleUserActive, useDeleteUser, useReenviarConvite } from '@/hooks/use-users';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { MenuAction } from '@/components/ui/action-menu';
import { ListTable } from '@/components/ui/list-table';
import { quantos } from '@/lib/quantos';
import { DepartamentosDoUsuario } from './departamentos-do-usuario';
import { EditUserDialog } from './edit-user-dialog';
import { motivoParaNaoAgirNaConta, motivoParaNaoReenviar } from './perfis-do-usuario/perfis-escolhidos';
import { andamentoDoConvite, SituacaoDaConta, UltimoAcesso } from './situacao-da-conta';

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
  const { data: perfis } = usePerfis();
  const { data: concessao } = useConcessao();
  const { modoUso } = useModoUso();
  const { mutateAsync: toggleActive } = useToggleUserActive();
  const deleteUser = useDeleteUser();
  const reenviarConvite = useReenviarConvite();

  const [editingUser, setEditingUser] = useState<UserDto | null>(null);
  const [deletingUser, setDeletingUser] = useState<UserDto | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const currentUserId = session?.user?.id;

  const acessaTodos = ({ superAdmin, perfilEmpresa }: UserDto) =>
    superAdmin ||
    perfis?.find(({ id }) => id === perfilEmpresa?.id)?.permissoes.includes('ACESSAR_TODOS_DEPARTAMENTOS') === true;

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
    const impedimento = (acao: AcaoNaConta) =>
      isSelf ? `Você não pode ${acao} o próprio usuário.` : motivoParaNaoAgirNaConta(acao, user, concessao, modoUso);
    return [
      { label: 'Ver detalhes', icon: SquareArrowOutUpRight, href: `/admin/users/${user.id}` },
      {
        label: 'Editar usuário',
        icon: Pencil,
        onSelect: () => setEditingUser(user),
      },
      ...(user.convite
        ? [
            {
              label: 'Reenviar Convite',
              icon: Mail,
              disabledReason: reenviarConvite.isPending
                ? 'Envio em andamento…'
                : motivoParaNaoReenviar(user, concessao, modoUso),
              onSelect: () => reenviarConvite.mutate(user.id),
            },
          ]
        : []),
      {
        label: user.isActive ? 'Desativar usuário' : 'Ativar usuário',
        icon: user.isActive ? CircleOff : CircleCheck,
        disabledReason:
          togglingId === user.id ? 'Alteração em andamento…' : impedimento(user.isActive ? 'desativar' : 'ativar'),
        onSelect: () => void handleToggleActive(user),
      },
      {
        label: 'Excluir usuário',
        icon: Trash2,
        tone: 'danger',
        disabledReason: impedimento('excluir'),
        onSelect: () => setDeletingUser(user),
      },
    ];
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">Usuários do sistema</h3>
          {users && <p className="mt-0.5 text-xs text-muted-foreground">{quantos(users.length, 'usuário cadastrado', 'usuários cadastrados')}</p>}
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
                <div className="min-w-0 md:max-w-64">
                  <p className="line-clamp-3 wrap-anywhere" title={user.name}>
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
            header: 'Perfil da empresa',
            cell: (user) =>
              user.superAdmin ? 'Super Admin' : (user.perfilEmpresa?.nome ?? 'Nenhum'),
          },
          {
            header: 'Departamentos',
            cell: (user) => (
              <DepartamentosDoUsuario user={user} acessaTodos={acessaTodos(user)} departamentos={departamentos} />
            ),
          },
          {
            header: 'Último acesso',
            cell: (user) => <UltimoAcesso user={user} />,
          },
          {
            header: 'Status',
            cell: (user) => (togglingId === user.id ? 'Alterando…' : <SituacaoDaConta user={user} />),
            note: andamentoDoConvite,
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
