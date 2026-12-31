import type { Session } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import type { MeResponseDto, ModoUso, PermissaoDaEmpresa } from '@ged/types';
import { chooseDepartment, type SessionDepartment } from './active-department';
import { fetchPerfil, PERFIL_TIMEOUT_MS } from './perfil';

/**
 * O token da sessão guarda, do perfil do usuário (`GET /auth/me`), só o que o middleware precisa
 * para decidir quem abre cada endereço: se é o Super Admin, as permissões da empresa, o Modo de uso e o
 * departamento escolhido. Ele vai inteiro no cookie, a cada requisição, e por isso nada nele cresce
 * com o número de departamentos. É relido de tempos em tempos, para seguir as mudanças de perfil.
 */
const PROFILE_MAX_AGE_MS = 60_000;

export function isProfileStale(token: JWT): boolean {
  const checkedAt = token.profileCheckedAt;
  return typeof checkedAt !== 'number' || Date.now() - checkedAt >= PROFILE_MAX_AGE_MS;
}

/**
 * Grava no token o perfil que a API acabou de devolver. O departamento é o pedido ou o atual, se a
 * pessoa ainda o tem. Quem deixou de o ter escolhe outro, mesmo que reste um só: até lá a sessão guarda
 * qual era, para a tela de seleção dizer o que houve. Login, releitura e troca passam todos por aqui.
 */
export function applyProfile(token: JWT, perfil: MeResponseDto, requestedId?: unknown): JWT {
  const { superAdmin, permissoesDaEmpresa, modoUso, departamentos, veDepartamentoInativo } = perfil;
  const active = token.departamentoAtivo as SessionDepartment | null | undefined;
  const anterior = active ?? (token.departamentoPerdido as SessionDepartment | null | undefined);
  const perdido = anterior && !departamentos.some(({ id }) => id === anterior.id) ? anterior : null;
  const pedido = departamentos.some(({ id }) => id === requestedId);
  const departamentoAtivo = perdido && !pedido ? null : chooseDepartment(departamentos, requestedId, active?.id);
  return {
    ...token,
    superAdmin,
    permissoesDaEmpresa,
    modoUso,
    departamentoAtivo,
    departamentoPerdido: departamentoAtivo ? null : perdido,
    temDepartamentos: departamentos.length > 0,
    veDepartamentoInativo,
    profileCheckedAt: Date.now(),
  };
}

/** Relê o perfil. Sem resposta da API, ou fora do prazo, fica o que já havia. */
export async function refreshProfile(token: JWT, requestedId?: unknown): Promise<JWT> {
  try {
    const perfil = await fetchPerfil(token.accessToken as string, AbortSignal.timeout(PERFIL_TIMEOUT_MS));
    return applyProfile(token, perfil, requestedId);
  } catch {
    return { ...token, profileCheckedAt: Date.now() };
  }
}

/**
 * `useSession().update(dados)`: relê o perfil e aplica o que a tela pediu. O nome vem de quem o
 * acabou de gravar, porque `GET /auth/me` não o traz.
 */
export async function updateSession(token: JWT, requested: unknown): Promise<JWT> {
  const { name, selectedDepartmentId } = (requested ?? {}) as Readonly<Record<string, unknown>>;
  const fresh = await refreshProfile(token, selectedDepartmentId);
  return typeof name === 'string' && name !== '' ? { ...fresh, name } : fresh;
}

/** O que o token acrescenta a `session.user`. */
export function sessionUserOf(token: JWT) {
  return {
    id: token.sub,
    sub: token.sub,
    accessToken: token.accessToken as string,
    superAdmin: token.superAdmin === true,
    permissoesDaEmpresa: (token.permissoesDaEmpresa ?? []) as PermissaoDaEmpresa[],
    modoUso: token.modoUso as ModoUso | undefined,
    departamentoAtivo: (token.departamentoAtivo ?? null) as SessionDepartment | null,
    departamentoPerdido: (token.departamentoPerdido ?? null) as SessionDepartment | null,
    temDepartamentos: token.temDepartamentos === true,
    veDepartamentoInativo: token.veDepartamentoInativo === true,
  };
}

/** O perfil já mudou, no que a sessão guarda dele, e ela ainda não sabe? */
export function isSessionBehind(user: Session['user'], perfil: MeResponseDto): boolean {
  const { departamentoAtivo, departamentoPerdido } = user;
  const expected = sessionUserOf(applyProfile({ departamentoAtivo, departamentoPerdido }, perfil));
  const guardado = ({
    superAdmin, permissoesDaEmpresa, modoUso, departamentoAtivo, departamentoPerdido, temDepartamentos,
    veDepartamentoInativo,
  }: Session['user']) =>
    JSON.stringify([
      superAdmin, permissoesDaEmpresa, modoUso, departamentoAtivo?.id, departamentoAtivo?.nome,
      departamentoPerdido?.id, temDepartamentos, veDepartamentoInativo,
    ]);
  return guardado(user) !== guardado(expected);
}
