import type { PerfisDoUsuarioInput, UserDto } from '@ged/types';

type Pedir = <T>(method: string, rota: string, data?: unknown) => Promise<T>;

/** Deixa a pessoa com estes perfis. Devolve a função que a deixa como estava. */
export async function darPerfis(
  pedir: Pedir,
  email: string,
  perfis: PerfisDoUsuarioInput,
): Promise<() => Promise<unknown>> {
  const usuario = (await pedir<readonly UserDto[]>('GET', '/users')).find((u) => u.email === email);
  if (!usuario) throw new Error(`Usuário ${email} não encontrado.`);
  const antes: PerfisDoUsuarioInput = {
    perfilEmpresaId: usuario.perfilEmpresa?.id ?? null,
    departamentos: usuario.departamentos.map(({ departamentoId, perfil }) => ({ departamentoId, perfilId: perfil.id })),
  };
  await pedir('PATCH', `/users/${usuario.id}`, perfis);
  return () => pedir('PATCH', `/users/${usuario.id}`, antes);
}
