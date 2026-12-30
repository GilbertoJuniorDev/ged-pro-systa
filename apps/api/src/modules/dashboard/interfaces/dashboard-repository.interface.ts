import type { DashboardClasseCount, DashboardTipoDocumentalCount } from '@ged/types';
import type { Acesso } from '../../acesso/acesso';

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

export interface DashboardClasseCounts {
  readonly classes: readonly DashboardClasseCount[];
  readonly semClasse: number;
}

export interface DashboardTipoDocumentalCounts {
  readonly tipos: readonly DashboardTipoDocumentalCount[];
  readonly semTipo: number;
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
  // De quem é o Dashboard: conta só o que a pessoa vê.
  readonly acesso: Acesso;
  readonly departamentoId: string;
}

// Cada contagem usa o predicado da lista correspondente (`aplicarFiltroDe…`), então o número é
// sempre o total da lista que o indicador abre.
export interface IDashboardRepository {
  countTotal(filtro: DashboardFiltro): Promise<number>;
  countByFase(filtro: DashboardFiltro): Promise<DashboardFaseCounts>;
  countByNivelAcesso(filtro: DashboardFiltro): Promise<DashboardNivelAcessoCounts>;
  countByDestinacaoFinal(filtro: DashboardFiltro): Promise<DashboardDestinacaoFinalCounts>;
  // Pela Classe que o item da lista mostra: a própria ou, em Dossiê, a do Dossiê.
  countByClasse(filtro: DashboardFiltro): Promise<DashboardClasseCounts>;
  countByTipoDocumental(filtro: DashboardFiltro): Promise<DashboardTipoDocumentalCounts>;
  countArquivos(filtro: DashboardFiltro): Promise<number>;
  // Itens da fila Classificar documentos: Dossiês sem Classe + Documentos avulsos sem Classe.
  countPendentesClassificacao(filtro: DashboardFiltro): Promise<number>;
  // Para a seleção de departamento: countVencidos e countPendentesClassificacao de vários de uma vez,
  // numa só consulta por lista. Cada departamento pedido vem no mapa.
  countVencidosPorDepartamento(acesso: Acesso, departamentoIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
  countPendentesClassificacaoPorDepartamento(
    acesso: Acesso,
    departamentoIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>>;
  // Ver `../documents/ciclo-de-vida-sql.ts`.
  countAptosTransferencia(filtro: DashboardFiltro): Promise<number>;
  countAguardandoDestinacao(filtro: DashboardFiltro): Promise<number>;
  // Ver `../documents/validade.ts`.
  countVencidos(filtro: DashboardFiltro): Promise<number>;
  sumArmazenamentoBytes(filtro: DashboardFiltro): Promise<number>;
  // Todos os Conteúdos guardados pela empresa, inclusive os da Lixeira, que ainda ocupam espaço.
  sumArmazenamentoEmpresaBytes(): Promise<number>;
  // Pelo mês em São Paulo, a partir de `desdeMes` ('AAAA-MM').
  countCriadosPorMes(
    filtro: DashboardFiltro,
    desdeMes: string,
  ): Promise<DashboardDocumentosPorMesRow[]>;
  countPorDepartamento(acesso: Acesso): Promise<DashboardDepartamentoCountRow[]>;
  countUsuariosAtivos(): Promise<number>;
  countDepartamentos(): Promise<number>;
}
