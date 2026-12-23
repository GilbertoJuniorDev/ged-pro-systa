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

export interface DashboardFiltro {
  // null = papel privilegiado (SUPER_ADMIN/ADMIN), sem restrição. Ver `resolveAccessScope`.
  readonly accessScope: AccessScope | null;
  // Sem ele, conta tudo o que o usuário vê.
  readonly departamentoId?: string;
}

// Cada contagem usa o predicado da lista correspondente (`aplicarFiltroDe…`), então o número é
// sempre o total da lista que o indicador abre.
export interface IDashboardRepository {
  countTotal(filtro: DashboardFiltro): Promise<number>;
  countByFase(filtro: DashboardFiltro): Promise<DashboardFaseCounts>;
  countByNivelAcesso(filtro: DashboardFiltro): Promise<DashboardNivelAcessoCounts>;
  countByDestinacaoFinal(filtro: DashboardFiltro): Promise<DashboardDestinacaoFinalCounts>;
  countArquivos(filtro: DashboardFiltro): Promise<number>;
  // Itens da fila Classificar documentos: Dossiês sem Classe + Documentos avulsos sem Classe.
  countPendentesClassificacao(filtro: DashboardFiltro): Promise<number>;
  // Ver `../documents/ciclo-de-vida-sql.ts`.
  countAptosTransferencia(filtro: DashboardFiltro): Promise<number>;
  countAguardandoDestinacao(filtro: DashboardFiltro): Promise<number>;
  // Ver `../documents/validade.ts`.
  countVencidos(filtro: DashboardFiltro): Promise<number>;
  sumArmazenamentoBytes(filtro: DashboardFiltro): Promise<number>;
  // Todos os Conteúdos guardados pela empresa, inclusive os da Lixeira, que ainda ocupam espaço.
  sumArmazenamentoEmpresaBytes(): Promise<number>;
  countCriadosPorMes(
    filtro: DashboardFiltro,
    since: Date,
  ): Promise<DashboardDocumentosPorMesRow[]>;
  // Sempre sem escopo — a rota que consome este método já é ADMIN/SUPER_ADMIN-only.
  countPorDepartamento(): Promise<DashboardDepartamentoCountRow[]>;
  countUsuariosAtivos(): Promise<number>;
  countDepartamentos(): Promise<number>;
}
