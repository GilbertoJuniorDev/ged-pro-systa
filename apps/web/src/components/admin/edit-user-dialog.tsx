'use client';

import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import type { UserDto } from '@/types';
import { useUpdateUser } from '@/hooks/use-users';
import { Dialog } from '@/components/ui/dialog';
import { nomeAEnviar, nomeEditadoSchema } from './nome-da-pessoa';
import { PerfisDoUsuario } from './perfis-do-usuario/perfis-do-usuario';
import {
  mesmosPerfis,
  motivoDoBloqueio,
  perfisDe,
  perfisEscolhidosSchema,
} from './perfis-do-usuario/perfis-escolhidos';

const editUserSchema = (nomeAtual: string) =>
  z.object({ name: nomeEditadoSchema(nomeAtual), perfis: perfisEscolhidosSchema });

type EditUserFormData = z.infer<ReturnType<typeof editUserSchema>>;

interface EditUserDialogProps {
  user: UserDto;
  onClose: () => void;
}

export function EditUserDialog({ user, onClose }: EditUserDialogProps) {
  const { data: session } = useSession();
  const { mutateAsync } = useUpdateUser();
  const router = useRouter();

  const atuais = perfisDe(user);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<EditUserFormData>({
    resolver: zodResolver(editUserSchema(user.name)),
    defaultValues: { name: user.name, perfis: atuais },
  });

  const onSubmit = async (data: EditUserFormData) => {
    try {
      await mutateAsync({
        id: user.id,
        // Sem mudança, os perfis não vão: a API recusaria a quem não pode dá-los.
        payload: { name: nomeAEnviar(data.name), ...(mesmosPerfis(data.perfis, atuais) ? {} : data.perfis) },
      });
    } catch {
      return; // useUpdateUser já mostrou o erro; a janela fica aberta com os dados
    }

    router.refresh(); // o nome no menu vem do servidor
    onClose();
  };

  return (
    <Dialog
      title="Editar Usuário"
      description={user.email}
      size="lg"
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

      <Controller
        control={control}
        name="perfis"
        render={({ field }) => (
          <PerfisDoUsuario
            value={field.value}
            atual={atuais}
            onChange={field.onChange}
            motivoBloqueio={motivoDoBloqueio(user, session?.user?.id)}
          />
        )}
      />
    </Dialog>
  );
}
