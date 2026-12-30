import { z } from 'zod';
import { nomeDaPermissao, permissoesQueImpedem, permissoesVisiveis, ROLE, type AcaoNaConta, type CodigoPermissao, type ConcessaoDto, type ModoUso, type PerfilDto, type UserDto } from '@ged/types';

export const perfisEscolhidosSchema = z.object({
  perfilEmpresaId: z.string().nullable(),
  departamentos: z.array(z.object({ departamentoId: z.string(), perfilId: z.string() })),
});

/** Os perfis de uma pessoa enquanto se edita, no formato em que a API os recebe. */
export type PerfisEscolhidos = z.infer<typeof perfisEscolhidosSchema>;

export const NENHUM_PERFIL: PerfisEscolhidos = { perfilEmpresaId: null, departamentos: [] };

/** Sempre na mesma ordem: desfazer uma escolha volta exatamente ao que era. */
const emOrdem = (departamentos: PerfisEscolhidos['departamentos']) =>
  [...departamentos].sort((a, b) => a.departamentoId.localeCompare(b.departamentoId));

export function perfisDe(user: UserDto): PerfisEscolhidos {
  return {
    perfilEmpresaId: user.perfilEmpresa?.id ?? null,
    departamentos: emOrdem(
      user.departamentos.map(({ departamentoId, perfil }) => ({ departamentoId, perfilId: perfil.id })),
    ),
  };
}

export function perfilEm({ departamentos }: PerfisEscolhidos, id: string): string | null {
  return departamentos.find(({ departamentoId }) => departamentoId === id)?.perfilId ?? null;
}

/** `null` retira a pessoa do departamento. */
export function comPerfilEm(perfis: PerfisEscolhidos, id: string, perfilId: string | null): PerfisEscolhidos {
  const outros = perfis.departamentos.filter(({ departamentoId }) => departamentoId !== id);
  return {
    ...perfis,
    departamentos: perfilId === null ? outros : emOrdem([...outros, { departamentoId: id, perfilId }]),
  };
}

export function mesmosPerfis(a: PerfisEscolhidos, b: PerfisEscolhidos): boolean {
  return (
    a.perfilEmpresaId === b.perfilEmpresaId &&
    a.departamentos.length === b.departamentos.length &&
    a.departamentos.every(({ departamentoId, perfilId }) => perfilEm(b, departamentoId) === perfilId)
  );
}

/** Por que quem está conectado não muda perfil nenhum desta pessoa. */
export function motivoDoBloqueio(user: UserDto, conectadoId: string | undefined): string | undefined {
  if (user.role === ROLE.SUPER_ADMIN) return 'O Super Admin é da Systa: tem acesso a tudo e não recebe perfis.';
  if (user.id === conectadoId) return 'Ninguém altera os próprios perfis. Peça a outro Administrador.';
  return undefined;
}

/**
 * Por que quem está conectado não desativa, reativa, exclui nem convida de novo esta pessoa: a API exige as mesmas
 * permissões que para retirar cada perfil dela, salvo as que `permissoesQueImpedem` dispensa.
 */
export function motivoParaNaoAgirNaConta(
  acao: AcaoNaConta,
  user: UserDto,
  concessao: ConcessaoDto | undefined,
  modoUso: ModoUso,
): string | undefined {
  if (!concessao) return undefined;
  const { empresa, departamentos, demaisDepartamentos } = concessao;
  const faltam = permissoesQueImpedem(acao, [
    ...((user.perfilEmpresa && empresa[user.perfilEmpresa.id]) ?? []),
    ...user.departamentos.flatMap(
      ({ departamentoId, perfil }) => (departamentos[departamentoId] ?? demaisDepartamentos)[perfil.id] ?? [],
    ),
  ]);
  if (faltam.length === 0) return undefined;
  return `Só age nesta conta quem tem as permissões dela. ${motivoDaFalta([...new Set(faltam)], modoUso)}`;
}

/** Por que o Convite desta pessoa não pode ser reenviado agora. */
export function motivoParaNaoReenviar(
  user: UserDto,
  concessao: ConcessaoDto | undefined,
  modoUso: ModoUso,
): string | undefined {
  if (!user.isActive) return 'Ative o usuário antes de reenviar o Convite.';
  return motivoParaNaoAgirNaConta('convidar', user, concessao, modoUso);
}

/** "Você não tem …", com os nomes do Modo de uso. */
export function motivoDaFalta(faltam: readonly CodigoPermissao[], modoUso: ModoUso): string {
  return `Você não tem ${nomesDasPermissoes(faltam, modoUso)}.`;
}

export const nomesDasPermissoes = (codigos: readonly CodigoPermissao[], modoUso: ModoUso): string =>
  codigos.map((codigo) => `"${nomeDaPermissao(codigo, modoUso)}"`).join(', ');

/** Tudo o que o perfil permite no Modo de uso, em uma frase. */
export function resumoDoPerfil(perfil: PerfilDto, modoUso: ModoUso): string {
  const nomes = permissoesVisiveis(perfil.escopo, modoUso)
    .filter(({ codigo }) => perfil.permissoes.includes(codigo))
    .map(({ rotulo }) => rotulo);
  return nomes.length === 0 ? 'Não permite nada neste Modo de uso.' : `Permite: ${nomes.join(', ')}.`;
}
