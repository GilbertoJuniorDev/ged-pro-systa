import type { DepartmentDto } from '@ged/types';
import { abreConfiguracoes, type QuemAbre } from './route-access';

/** O que a sessão guarda do departamento escolhido. O resto vem do perfil do usuário (`usePerfil`). */
export type SessionDepartment = Pick<DepartmentDto, 'id' | 'nome'>;

/** O que a sessão guarda sobre o Departamento ativo. */
export interface DepartmentSelection extends QuemAbre {
  /** Sem ele, a pessoa ainda não escolheu ou perdeu o que tinha. */
  readonly departamentoAtivo?: SessionDepartment | null;
  /** Há ao menos um departamento em que a pessoa pode trabalhar. */
  readonly temDepartamentos?: boolean;
  /** Há departamento inativo cujos itens a pessoa vê. */
  readonly veDepartamentoInativo?: boolean;
}

/**
 * O primeiro destes ids que a pessoa ainda tem; senão o único departamento, que dispensa a
 * seleção; senão nenhum.
 */
export function chooseDepartment(
  departamentos: readonly SessionDepartment[],
  ...ids: readonly unknown[]
): SessionDepartment | null {
  const chosen = ids.flatMap((id) => departamentos.find((departamento) => departamento.id === id) ?? [])[0];
  const department = chosen ?? (departamentos.length === 1 ? departamentos[0] : undefined);
  return department ? { id: department.id, nome: department.nome } : null;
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
  return session.temDepartamentos !== true && abreConfiguracoes(session);
}

const DOCUMENTO_ROUTE = /^\/documents\/[0-9a-f]{8}-[0-9a-f-]{27}$/i;

/**
 * O link de um item, para quem não tem departamento em que trabalhar: abre sem Departamento ativo. O de um
 * Documento, sempre: a pessoa pode ter sido liberada para ele, e quem diz é a API. O de um Dossiê ou Arquivo, só
 * para quem tem os de um departamento inativo.
 */
export function abreLinkSemDepartamento(session: DepartmentSelection, pathname: string, search: URLSearchParams): boolean {
  if (session.departamentoAtivo || session.temDepartamentos === true) return false;
  if (DOCUMENTO_ROUTE.test(pathname)) return true;
  return session.veDepartamentoInativo === true && pathname === '/documents' && ['dossie', 'arquivo'].some((item) => search.get(item));
}

/** A tela exige um Departamento ativo que a sessão não tem? */
export function needsDepartmentSelection(
  session: DepartmentSelection,
  pathname: string,
  search: URLSearchParams,
): boolean {
  if (pathname === DEPARTMENT_SELECTION_ROUTE || session.departamentoAtivo) return false;
  if (canWorkWithoutDepartment(session) && isSettingsPath(pathname)) return false;
  return !abreLinkSemDepartamento(session, pathname, search);
}

/**
 * Para onde ir depois de trocar de departamento. Filtros, página e item aberto eram do anterior:
 * um detalhe volta à sua lista, e o Acervo fica só com a aba.
 */
export function pathAfterDepartmentSwitch(pathname: string, search: URLSearchParams): string {
  if (isSettingsPath(pathname)) return search.size > 0 ? `${pathname}?${search}` : pathname;
  if (DOCUMENTO_ROUTE.test(pathname)) return '/documents';
  if (pathname !== '/documents') return pathname;

  const kept = new URLSearchParams();
  for (const key of ['view', 'avulsos']) {
    const value = search.get(key);
    if (value) kept.set(key, value);
  }
  return kept.size > 0 ? `${pathname}?${kept}` : pathname;
}
