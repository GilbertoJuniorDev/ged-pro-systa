'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import type { UserDto } from '@/types';
import { useUpdateUser } from '@/hooks/use-users';
import { PerfisDoUsuario } from '@/components/admin/perfis-do-usuario/perfis-do-usuario';
import { mesmosPerfis, motivoDoBloqueio, perfisDe } from '@/components/admin/perfis-do-usuario/perfis-escolhidos';

/** Os perfis da pessoa. Nada muda antes de salvar. */
export function PerfisTab({ user }: { readonly user: UserDto }) {
  const { data: session } = useSession();
  const router = useRouter();
  const updateUser = useUpdateUser();
  const [atuais, setAtuais] = useState(() => perfisDe(user));
  const [escolhidos, setEscolhidos] = useState(atuais);
  const motivoBloqueio = motivoDoBloqueio(user, session?.user?.id);

  function salvar(): void {
    updateUser.mutate(
      { id: user.id, payload: escolhidos },
      {
        onSuccess: () => {
          setAtuais(escolhidos);
          router.refresh();
        },
      },
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <PerfisDoUsuario
        value={escolhidos}
        atual={atuais}
        onChange={setEscolhidos}
        motivoBloqueio={motivoBloqueio}
      />
      {motivoBloqueio === undefined && (
        <button
          type="button"
          onClick={salvar}
          disabled={updateUser.isPending || mesmosPerfis(escolhidos, atuais)}
          className="rounded-pill bg-primary px-5 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          {updateUser.isPending ? 'Salvando…' : 'Salvar perfis'}
        </button>
      )}
    </div>
  );
}
