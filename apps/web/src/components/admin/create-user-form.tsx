'use client';

import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useCreateUser } from '../../hooks/use-create-user';
import { CreateUserDadosAcesso } from './create-user-dados-acesso';
import { CreateUserDadosPessoais } from './create-user-dados-pessoais';
import { createUserSchema, type CreateUserFormData } from './create-user-schema';
import { PerfisDoUsuario } from './perfis-do-usuario/perfis-do-usuario';
import { NENHUM_PERFIL } from './perfis-do-usuario/perfis-escolhidos';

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
      pessoaFisica: { nome: '', sobrenome: '', cpf: '' },
      perfis: NENHUM_PERFIL,
    },
  });
  const { handleSubmit, reset, control } = form;

  const onSubmit = async (data: CreateUserFormData) => {
    try {
      await mutateAsync({
        name: `${data.pessoaFisica.nome} ${data.pessoaFisica.sobrenome}`,
        email: data.email,
        password: data.password,
        pessoaFisica: { ...data.pessoaFisica, cpf: data.pessoaFisica.cpf === '' ? null : data.pessoaFisica.cpf },
        ...data.perfis,
      });
    } catch {
      return; // useCreateUser já mostrou o erro; o que foi digitado fica
    }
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

      <TituloOpcional>Perfis</TituloOpcional>

      <Controller
        control={control}
        name="perfis"
        render={({ field }) => (
          <div className="max-w-3xl">
            <PerfisDoUsuario value={field.value} atual={NENHUM_PERFIL} onChange={field.onChange} />
          </div>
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
