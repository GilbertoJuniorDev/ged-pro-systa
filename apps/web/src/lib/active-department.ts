import type { DepartmentDto } from '@ged/types';
import { abreConfiguracoes, type QuemAbre } from './route-access';

/**
 * Departamento da sessão: só os ativos a que o usuário tem acesso (`GET /auth/me`). Não acrescente
 * campos: a lista vai no cookie, que tem limite de tamanho (ver `session-profile.spec.ts`). O resto
 * vem de `useDepartmentDetails` ou, no servidor, de `fetchDepartmentDetails`.
 */
export type SessionDepartment = Pick<DepartmentDto, 'id' | 'nome'>;

/** O que a sessão guarda sobre o Departamento ativo. */
export interface DepartmentSelection extends QuemAbre {
  readonly departamentos?: readonly SessionDepartment[];
  readonly selectedDepartmentId?: string | null;
}

/** O departamento escolhido, se o usuário ainda tem acesso a ele. */
export function findActiveDepartment(session: DepartmentSelection): SessionDepartment | null {
  return session.departamentos?.find(({ id }) => id === session.selectedDepartmentId) ?? null;
}

/**
 * Escolha válida para a lista atual: a pedida, se o acesso continua; senão o único
 * departamento, que dispensa a seleção; senão nenhuma.
 */
export function resolveSelection(session: DepartmentSelection): string | null {
  const active = findActiveDepartment(session);
  if (active) return active.id;
  const [only, ...others] = session.departamentos ?? [];
  return only && others.length === 0 ? only.id : null;
}

export const DEPARTMENT_SELECTION_ROUTE = '/selecionar-departamento';

/** Rotas de Configurações: não dependem do Departamento ativo. */
const SETTINGS_PREFIXES = [
  '/admin',
  '/configuracoes',
  '/sobre',
  // Únicos na instância; ficam em /documents porque quem não é administrador também os abre.
  '/documents/classificacao',
  '/documents/temporalidade',
] as const;

export function isSettingsPath(pathname: string): boolean {
  return SETTINGS_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Quem não tem departamento e cuida das Configurações precisa chegar a elas: numa instância ainda
 * sem departamentos, ou com um perfil da empresa e nenhum de departamento.
 */
export function canWorkWithoutDepartment(session: DepartmentSelection): boolean {
  return (session.departamentos ?? []).length === 0 && abreConfiguracoes(session);
}

/** A tela exige um Departamento ativo que a sessão não tem? */
export function needsDepartmentSelection(session: DepartmentSelection, pathname: string): boolean {
  if (pathname === DEPARTMENT_SELECTION_ROUTE || findActiveDepartment(session)) return false;
  return !(canWorkWithoutDepartment(session) && isSettingsPath(pathname));
}

/**
 * Para onde ir depois de trocar de departamento. Filtros, página e item aberto eram do anterior:
 * um detalhe volta à sua lista, e o Acervo fica só com a aba.
 */
export function pathAfterDepartmentSwitch(pathname: string, search: URLSearchParams): string {
  if (isSettingsPath(pathname)) return search.size > 0 ? `${pathname}?${search}` : pathname;
  if (/^\/documents\/[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(pathname)) return '/documents';
  if (pathname !== '/documents') return pathname;

  const kept = new URLSearchParams();
  for (const key of ['view', 'avulsos']) {
    const value = search.get(key);
    if (value) kept.set(key, value);
  }
  return kept.size > 0 ? `${pathname}?${kept}` : pathname;
}
