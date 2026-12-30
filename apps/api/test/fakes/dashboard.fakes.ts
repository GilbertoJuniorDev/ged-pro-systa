import type {
  DashboardFiltro,
  IDashboardRepository,
} from '@/modules/dashboard/interfaces/dashboard-repository.interface';

const zeros = (ids: readonly string[]) => new Map(ids.map((id) => [id, 0]));

/** Um Dashboard sem nada para contar, que guarda de quem e de que departamento cada número foi pedido. */
export class DashboardVazio implements IDashboardRepository {
  readonly filtros: DashboardFiltro[] = [];

  private contar<T>(filtro: DashboardFiltro, nada: T): Promise<T> {
    this.filtros.push(filtro);
    return Promise.resolve(nada);
  }

  countTotal = (filtro: DashboardFiltro) => this.contar(filtro, 0);
  countArquivos = (filtro: DashboardFiltro) => this.contar(filtro, 0);
  countPendentesClassificacao = (filtro: DashboardFiltro) => this.contar(filtro, 0);
  countAptosTransferencia = (filtro: DashboardFiltro) => this.contar(filtro, 0);
  countAguardandoDestinacao = (filtro: DashboardFiltro) => this.contar(filtro, 0);
  countVencidos = (filtro: DashboardFiltro) => this.contar(filtro, 0);
  sumArmazenamentoBytes = (filtro: DashboardFiltro) => this.contar(filtro, 0);
  countCriadosPorMes = (filtro: DashboardFiltro) => this.contar(filtro, []);
  // As pendências da seleção, de vários departamentos: zero em cada um dos pedidos.
  countVencidosPorDepartamento = (_acesso: unknown, ids: readonly string[]) => Promise.resolve(zeros(ids));
  countPendentesClassificacaoPorDepartamento = (_acesso: unknown, ids: readonly string[]) => Promise.resolve(zeros(ids));
  countByFase = (filtro: DashboardFiltro) => this.contar(filtro, { corrente: 0, intermediaria: 0, permanente: 0 });
  countByNivelAcesso = (filtro: DashboardFiltro) => this.contar(filtro, { publico: 0, restrito: 0, sigiloso: 0 });
  countByDestinacaoFinal = (filtro: DashboardFiltro) => this.contar(filtro, { guardaPermanente: 0, eliminacao: 0 });
  countByClasse = (filtro: DashboardFiltro) => this.contar(filtro, { classes: [], semClasse: 0 });
  countByTipoDocumental = (filtro: DashboardFiltro) => this.contar(filtro, { tipos: [], semTipo: 0 });

  // Da instalação inteira.
  sumArmazenamentoEmpresaBytes = () => Promise.resolve(4096);
  countPorDepartamento = () => Promise.resolve([]);
  countUsuariosAtivos = () => Promise.resolve(0);
  countDepartamentos = () => Promise.resolve(0);
}
