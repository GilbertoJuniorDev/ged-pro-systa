'use client';

import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { ROLE } from '@ged/types';
import { useCreateUser } from '../../hooks/use-create-user';
import { CreateUserDadosAcesso } from './create-user-dados-acesso';
import { CreateUserDadosPessoais } from './create-user-dados-pessoais';
import { createUserSchema, type CreateUserFormData } from './create-user-schema';
import { DepartamentosChecklist } from './departamentos-checklist';
import { PermissoesPorModulo } from './usuario-permissoes/permissoes-por-modulo';

function TituloOpcional({ children }: { readonly children: string }) {
  return (
    <div className="pt-1">
      <hr className="border-border mb-4" />
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-4">
        {children} <span className="text-muted-foreground font-normal normal-case">(opcional)</span>
      </p>
    </div>
  );
}

export function CreateUserForm() {
  const router = useRouter();
  const { mutateAsync, isPending } = useCreateUser();

  const form = useForm<CreateUserFormData>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      role: ROLE.VIEWER,
      pessoaFisica: { nome: '', sobrenome: '', cpf: '' },
      permissaoIds: [],
      departamentoIds: [],
    },
  });
  const { handleSubmit, reset, control, watch, setValue } = form;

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
      pessoaFisica: { ...data.pessoaFisica, cpf: data.pessoaFisica.cpf === '' ? null : data.pessoaFisica.cpf },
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

        <CreateUserDadosAcesso form={form} />
      </div>

      <TituloOpcional>Permissões de Acesso</TituloOpcional>

      <PermissoesPorModulo
        selected={new Set(selectedIds)}
        onToggle={(id, checked) => togglePermissoes([id], checked)}
        onToggleAll={togglePermissoes}
        className="sm:grid-cols-2 xl:grid-cols-3"
      />

      <TituloOpcional>Departamentos</TituloOpcional>

      <Controller
        control={control}
        name="departamentoIds"
        render={({ field }) => (
          <DepartamentosChecklist
            role={watch('role')}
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
