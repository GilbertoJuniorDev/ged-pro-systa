import type { AccessScope } from '../../documents/access-scope';

export const DASHBOARD_REPOSITORY = 'DASHBOARD_REPOSITORY';

export interface DashboardFaseCounts {
  readonly corrente: number;
  readonly intermediaria: number;
  readonly permanente: number;
}

export interface DashboardNivelAcessoCounts {
  readonly publico: number;
  readonly restrito: number;
  readonly sigiloso: number;
}

export interface DashboardDestinacaoFinalCounts {
  readonly guardaPermanente: number;
  readonly eliminacao: number;
}

export interface DashboardDocumentosPorMesRow {
  readonly mes: string;
  readonly total: number;
}

export interface DashboardDepartamentoCountRow {
  readonly departamentoId: string;
  readonly departamentoNome: string;
  readonly totalDocumentos: number;
}

// `scope: null` = papel privilegiado (SUPER_ADMIN/ADMIN), sem restrição por departamento.
// Ver `resolveAccessScope` em `../documents/access-scope.ts` para como o escopo é resolvido.
export interface IDashboardRepository {
  countTotal(scope: AccessScope | null): Promise<number>;
  countByFase(scope: AccessScope | null): Promise<DashboardFaseCounts>;
  countByNivelAcesso(scope: AccessScope | null): Promise<DashboardNivelAcessoCounts>;
  countByDestinacaoFinal(scope: AccessScope | null): Promise<DashboardDestinacaoFinalCounts>;
  countArquivos(scope: AccessScope | null): Promise<number>;
  // Itens da fila Classificar documentos: Dossiês sem Classe + Documentos avulsos sem Classe.
  countPendentesClassificacao(scope: AccessScope | null): Promise<number>;
  // Equivalentes ao módulo de ciclo de vida (`../documents/ciclo-de-vida.ts`):
  // `aptoTransferencia` e `aguardandoDestinacao`.
  countAptosTransferencia(scope: AccessScope | null): Promise<number>;
  countAguardandoDestinacao(scope: AccessScope | null): Promise<number>;
  // Validade anterior a hoje (no próprio dia o documento ainda vale).
  countVencidos(scope: AccessScope | null): Promise<number>;
  sumArmazenamentoBytes(scope: AccessScope | null): Promise<number>;
  countCriadosPorMes(
    scope: AccessScope | null,
    since: Date,
  ): Promise<DashboardDocumentosPorMesRow[]>;
  // Sempre sem escopo — a rota que consome este método já é ADMIN/SUPER_ADMIN-only.
  countPorDepartamento(): Promise<DashboardDepartamentoCountRow[]>;
  countUsuariosAtivos(): Promise<number>;
  countDepartamentos(): Promise<number>;
}
