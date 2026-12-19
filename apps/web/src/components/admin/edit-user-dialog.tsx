'use client';

import { useMemo } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { ROLE } from '@ged/types';
import type { UserDto } from '@/types';
import { useUpdateUser } from '@/hooks/use-users';
import { useDepartments } from '@/hooks/use-departments';
import { Combobox } from '@/components/ui/combobox';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { ROLE_LABELS } from '@/lib/role-labels';

const editUserSchema = z.object({
  name: z.string().min(2, 'Nome deve ter ao menos 2 caracteres'),
  role: z.enum([ROLE.ADMIN, ROLE.VIEWER]).optional(),
  departamentoIds: z.array(z.string().uuid()),
});

type EditUserFormData = z.infer<typeof editUserSchema>;

interface EditUserDialogProps {
  user: UserDto;
  onClose: () => void;
}

export function EditUserDialog({ user, onClose }: EditUserDialogProps) {
  const { data: session, update } = useSession();
  const { mutateAsync } = useUpdateUser();
  const { data: departamentosRaw } = useDepartments();
  const router = useRouter();

  const actingRole = session?.user?.role;

  const assignableRoles = useMemo(
    () =>
      actingRole === ROLE.SUPER_ADMIN
        ? [ROLE.ADMIN, ROLE.VIEWER]
        : [ROLE.VIEWER],
    [actingRole],
  );

  const departamentos = useMemo(
    () => (departamentosRaw ?? []).filter((d) => d.isActive).sort((a, b) => a.nome.localeCompare(b.nome)),
    [departamentosRaw],
  );

  const canEditRole = (assignableRoles as readonly string[]).includes(user.role);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<EditUserFormData>({
    resolver: zodResolver(editUserSchema),
    defaultValues: {
      name: user.name,
      role: canEditRole ? (user.role as EditUserFormData['role']) : undefined,
      departamentoIds: [...user.departamentoIds],
    },
  });

  const onSubmit = async (data: EditUserFormData) => {
    try {
      await mutateAsync({
        id: user.id,
        payload: {
          name: data.name,
          ...(canEditRole ? { role: data.role } : {}),
          departamentoIds: data.departamentoIds,
        },
      });
    } catch {
      return; // useUpdateUser já mostrou o erro; a janela fica aberta com os dados
    }

    const currentUserId = (session?.user as { sub?: string } | undefined)?.sub;
    if (currentUserId === user.id) {
      await update();
      router.refresh();
    }

    onClose();
  };

  return (
    <Dialog
      title="Editar Usuário"
      description={user.email}
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={isSubmitting}
      isDirty={isDirty}
    >
      <div>
        <label htmlFor="edit-name" className="block text-sm font-medium text-foreground mb-1.5">
          Nome completo
        </label>
        <input
          id="edit-name"
          type="text"
          autoComplete="name"
          className="w-full bg-background border border-border text-foreground placeholder:text-muted-foreground rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus:border-transparent transition-colors"
          {...register('name')}
        />
        {errors.name && (
          <p className="mt-1.5 text-xs text-danger">{errors.name.message}</p>
        )}
      </div>

      <div>
        <label htmlFor="edit-role" className="block text-sm font-medium text-foreground mb-1.5">
          Função
        </label>
        {canEditRole ? (
          <Controller
            name="role"
            control={control}
            render={({ field }) => (
              <Combobox
                id="edit-role"
                value={field.value}
                onValueChange={field.onChange}
                placeholder="Selecionar função…"
                error={!!errors.role}
                options={assignableRoles.map((role) => ({ value: role, label: ROLE_LABELS[role] ?? role }))}
              />
            )}
          />
        ) : (
          <div className="w-full bg-foreground/5 border border-border text-muted-foreground rounded-lg px-3.5 py-2.5 text-sm">
            {ROLE_LABELS[user.role] ?? user.role}
          </div>
        )}
        {errors.role && (
          <p className="mt-1.5 text-xs text-danger">{errors.role.message}</p>
        )}
      </div>

      <div>
        <p className="block text-sm font-medium text-foreground mb-1.5">
          Departamentos <span className="text-muted-foreground font-normal">(opcional)</span>
        </p>
        <Controller
          control={control}
          name="departamentoIds"
          render={({ field }) => (
            <div className="rounded-lg border border-border bg-foreground/5 overflow-hidden">
              {departamentos.length === 0 ? (
                <p className="text-xs text-muted-foreground italic text-center py-4">
                  Nenhum departamento cadastrado.
                </p>
              ) : (
                <div className="px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                  {departamentos.map((departamento) => {
                    const isChecked = (field.value ?? []).includes(departamento.id);
                    return (
                      <label
                        key={departamento.id}
                        className="flex items-start gap-3 cursor-pointer group"
                      >
                        <Checkbox
                          className="mt-0.5"
                          checked={isChecked}
                          onChange={(e) => {
                            const current = field.value ?? [];
                            if (e.target.checked) {
                              field.onChange([...current, departamento.id]);
                            } else {
                              field.onChange(current.filter((id) => id !== departamento.id));
                            }
                          }}
                        />
                        <span className="text-sm text-foreground group-hover:text-foreground transition-colors leading-tight">
                          {departamento.nome}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        />
      </div>
    </Dialog>
  );
}
