import type { CriarPerfilInput, PerfilDto, PerfisDoUsuarioInput, UserDto } from '@ged/types';

export type Pedir = <T>(method: string, rota: string, data?: unknown) => Promise<T>;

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

export const criarPerfil = (pedir: Pedir, perfil: CriarPerfilInput): Promise<PerfilDto> =>
  pedir<PerfilDto>('POST', '/perfis', perfil);

/** Remove os perfis de teste, pelo começo do nome, depois de retirá-los de quem os tem. */
export async function removerPerfis(pedir: Pedir, prefixo: string): Promise<void> {
  const deTeste = (await pedir<readonly PerfilDto[]>('GET', '/perfis')).filter(({ nome }) => nome.startsWith(prefixo));
  const ehDeTeste = (id: string | undefined) => deTeste.some((perfil) => perfil.id === id);
  for (const { id, perfilEmpresa, departamentos } of await pedir<readonly UserDto[]>('GET', '/users')) {
    if (![perfilEmpresa, ...departamentos.map(({ perfil }) => perfil)].some((perfil) => ehDeTeste(perfil?.id))) continue;
    const ficam: PerfisDoUsuarioInput = {
      perfilEmpresaId: perfilEmpresa && !ehDeTeste(perfilEmpresa.id) ? perfilEmpresa.id : null,
      departamentos: departamentos
        .filter(({ perfil }) => !ehDeTeste(perfil.id))
        .map(({ departamentoId, perfil }) => ({ departamentoId, perfilId: perfil.id })),
    };
    await pedir('PATCH', `/users/${id}`, ficam);
  }
  for (const { id } of deTeste) await pedir('DELETE', `/perfis/${id}`);
}
