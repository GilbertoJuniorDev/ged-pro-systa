'use client';

import { useMemo } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { ROLE } from '@ged/types';
import { useCreateUser } from '../../hooks/use-create-user';
import { Combobox } from '@/components/ui/combobox';
import { PasswordStrengthBar, PasswordStrengthCriteria } from '@/components/ui/password-strength';
import { ROLE_LABELS } from '@/lib/role-labels';
import { CreateUserDadosPessoais } from './create-user-dados-pessoais';
import { createUserSchema, type CreateUserFormData } from './create-user-schema';
import { DepartamentosChecklist } from './departamentos-checklist';
import { PermissoesPorModulo } from './usuario-permissoes/permissoes-por-modulo';

export function CreateUserForm() {
  const router = useRouter();
  const { data: session } = useSession();
  const { mutateAsync, isPending } = useCreateUser();

  const actingRole = session?.user?.role;

  const assignableRoles = useMemo(
    () =>
      actingRole === ROLE.SUPER_ADMIN
        ? [ROLE.ADMIN, ROLE.VIEWER]
        : [ROLE.VIEWER],
    [actingRole],
  );

  const form = useForm<CreateUserFormData>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { role: ROLE.VIEWER, permissaoIds: [], departamentoIds: [] },
  });
  const {
    register,
    handleSubmit,
    reset,
    control,
    watch,
    setValue,
    formState: { errors },
  } = form;

  const selectedIds = watch('permissaoIds') ?? [];

  const togglePermissoes = (ids: readonly string[], checked: boolean) => {
    const outras = selectedIds.filter((id) => !ids.includes(id));
    setValue('permissaoIds', checked ? [...outras, ...ids] : outras, { shouldDirty: true });
  };

  const onSubmit = async (data: CreateUserFormData) => {
    await mutateAsync({
      name: `${data.pessoaFisica.nome} ${data.pessoaFisica.sobrenome}`,
      email: data.email,
      password: data.password,
      role: data.role,
      pessoaFisica: data.pessoaFisica,
      permissaoIds: data.permissaoIds && data.permissaoIds.length > 0 ? data.permissaoIds : undefined,
      departamentoIds:
        data.departamentoIds && data.departamentoIds.length > 0 ? data.departamentoIds : undefined,
    });
    reset();
    router.push('/admin/users');
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>

      {/* Grid 2 colunas: Dados Pessoais | Dados de Acesso */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-0">

        <CreateUserDadosPessoais form={form} />

        {/* Coluna direita — Dados de Acesso */}
        <div className="space-y-5 mt-6 lg:mt-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Dados de Acesso</p>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-foreground mb-1.5">
              E-mail
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              className="w-full bg-background border border-border text-foreground placeholder:text-muted-foreground rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus:border-transparent transition-colors"
              placeholder="usuario@empresa.com"
              {...register('email')}
            />
            {errors.email && (
              <p className="mt-1.5 text-xs text-danger">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-foreground mb-1">
              Senha
            </label>
            <PasswordStrengthBar password={watch('password') ?? ''} />
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              className="w-full bg-background border border-border text-foreground placeholder:text-muted-foreground rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus:border-transparent transition-colors"
              placeholder="Mínimo 8 caracteres"
              {...register('password')}
            />
            <PasswordStrengthCriteria password={watch('password') ?? ''} />
            {errors.password && (
              <p className="mt-1.5 text-xs text-danger">{errors.password.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-foreground mb-1.5">
              Confirmar senha
            </label>
            <input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              className="w-full bg-background border border-border text-foreground placeholder:text-muted-foreground rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus:border-transparent transition-colors"
              placeholder="Repita a senha"
              {...register('confirmPassword')}
            />
            {errors.confirmPassword && (
              <p className="mt-1.5 text-xs text-danger">{errors.confirmPassword.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="role" className="block text-sm font-medium text-foreground mb-1.5">
              Função
            </label>
            <Controller
              name="role"
              control={control}
              render={({ field }) => (
                <Combobox
                  id="role"
                  value={field.value}
                  onValueChange={field.onChange}
                  placeholder="Selecionar função…"
                  error={!!errors.role}
                  options={assignableRoles.map((role) => ({ value: role, label: ROLE_LABELS[role] ?? role }))}
                />
              )}
            />
            {errors.role && (
              <p className="mt-1.5 text-xs text-danger">{errors.role.message}</p>
            )}
          </div>
        </div>
      </div>

      {/* Permissões de Acesso */}
      <div className="pt-1">
        <hr className="border-border mb-4" />
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-4">
          Permissões de Acesso <span className="text-muted-foreground font-normal normal-case">(opcional)</span>
        </p>
      </div>

      <PermissoesPorModulo
        selected={new Set(selectedIds)}
        onToggle={(id, checked) => togglePermissoes([id], checked)}
        onToggleAll={togglePermissoes}
        className="sm:grid-cols-2 xl:grid-cols-3"
      />

      {/* Departamentos */}
      <div className="pt-1">
        <hr className="border-border mb-4" />
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-4">
          Departamentos <span className="text-muted-foreground font-normal normal-case">(opcional)</span>
        </p>
      </div>

      <Controller
        control={control}
        name="departamentoIds"
        render={({ field }) => (
          <DepartamentosChecklist
            value={field.value}
            onChange={field.onChange}
            className="xl:grid-cols-3"
          />
        )}
      />

      <button
        type="submit"
        disabled={isPending}
        className="w-full py-2.5 px-4 text-sm font-semibold rounded-pill bg-primary hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed text-primary-foreground transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
      >
        {isPending ? 'Criando…' : 'Criar Usuário'}
      </button>
    </form>
  );
}