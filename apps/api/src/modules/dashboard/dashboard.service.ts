import { Inject, Injectable } from '@nestjs/common';
import type { ArmazenamentoEmpresa, DashboardDocumentosPorMes, PendenciasDoDepartamentoDto } from '@ged/types';
import type { JwtPayload } from '@ged/types';
import { MODO_USO } from '@ged/database';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { SubscriptionService } from '../subscription/subscription.service';
import { ModoUsoService } from '../modo-uso/modo-uso.service';
import { temNoDepartamento } from '../acesso/acesso';
import { ContaAtualService } from '../acesso/conta-atual.service';
import { DASHBOARD_REPOSITORY } from './interfaces/dashboard-repository.interface';
import type {
  DashboardDocumentosPorMesRow,
  DashboardFiltro,
  IDashboardRepository,
} from './interfaces/dashboard-repository.interface';
import {
  DashboardSummaryGedResponseDto,
  DashboardSummaryRedResponseDto,
} from './dto/dashboard-summary-response.dto';
import type { DashboardSummaryResponseDto } from './dto/dashboard-summary-response.dto';
import { DashboardAdminSummaryResponseDto } from './dto/dashboard-admin-summary-response.dto';

// Janela do gráfico "documentos criados por mês" no summary: mês atual + 5 anteriores.
const MESES_HISTORICO = 6;

const BYTES_POR_GB = 1024 ** 3;

@Injectable()
export class DashboardService {
  constructor(
    @Inject(DASHBOARD_REPOSITORY)
    private readonly dashboardRepository: IDashboardRepository,
    private readonly modoUsoService: ModoUsoService,
    private readonly subscriptionService: SubscriptionService,
    private readonly contaAtual: ContaAtualService,
  ) {}

  // O que a pessoa vê no departamento.
  async getSummary(
    user: JwtPayload,
    departamentoId: string,
  ): Promise<DashboardSummaryResponseDto> {
    const [acesso, { modoUso }] = await Promise.all([
      this.contaAtual.acesso(user),
      this.modoUsoService.obterModoAtual(),
    ]);
    const filtro: DashboardFiltro = { acesso, departamentoId };
    const meses = this.lastMonthKeys(MESES_HISTORICO);

    const [
      totalArquivos,
      totalDocumentos,
      armazenamentoTotalBytes,
      armazenamentoEmpresa,
      documentosVencidos,
      documentosPorNivelAcesso,
      criadosPorMes,
    ] = await Promise.all([
      this.dashboardRepository.countArquivos(filtro),
      this.dashboardRepository.countTotal(filtro),
      this.dashboardRepository.sumArmazenamentoBytes(filtro),
      this.armazenamentoDaEmpresa(),
      this.dashboardRepository.countVencidos(filtro),
      this.dashboardRepository.countByNivelAcesso(filtro),
      this.dashboardRepository.countCriadosPorMes(filtro, meses[0] ?? ''),
    ]);
    const comuns = {
      totalArquivos,
      totalDocumentos,
      armazenamentoTotalBytes,
      armazenamentoEmpresa,
      documentosVencidos,
      documentosPorNivelAcesso,
      documentosCriadosPorMes: this.fillMesesComZeros(meses, criadosPorMes),
    };

    if (modoUso === MODO_USO.RED) {
      const { tipos, semTipo } = await this.dashboardRepository.countByTipoDocumental(filtro);
      return new DashboardSummaryRedResponseDto({
        ...comuns,
        // KPI "Confidenciais": tudo que não é Público (Restrito + Sigiloso).
        documentosConfidenciais: documentosPorNivelAcesso.restrito + documentosPorNivelAcesso.sigiloso,
        documentosPorTipoDocumental: tipos,
        documentosSemTipoDocumental: semTipo,
      });
    }

    const [
      itensPendentesClassificacao,
      documentosAptosTransferencia,
      documentosAguardandoDestinacao,
      documentosPorFase,
      documentosPorDestinacaoFinal,
      { classes, semClasse },
    ] = await Promise.all([
      this.dashboardRepository.countPendentesClassificacao(filtro),
      this.dashboardRepository.countAptosTransferencia(filtro),
      this.dashboardRepository.countAguardandoDestinacao(filtro),
      this.dashboardRepository.countByFase(filtro),
      this.dashboardRepository.countByDestinacaoFinal(filtro),
      this.dashboardRepository.countByClasse(filtro),
    ]);
    return new DashboardSummaryGedResponseDto({
      ...comuns,
      itensPendentesClassificacao,
      documentosAptosTransferencia,
      documentosAguardandoDestinacao,
      documentosPorFase,
      documentosPorDestinacaoFinal,
      documentosPorClasse: classes,
      documentosSemClasse: semClasse,
    });
  }

  // Para a seleção de departamento, de todos de uma vez: cada número é o total da lista que a pessoa abre
  // no departamento. Nulo: ela não abre a lista.
  async getPendencias(user: JwtPayload): Promise<PendenciasDoDepartamentoDto[]> {
    const [acesso, { modoUso }] = await Promise.all([
      this.contaAtual.acesso(user),
      this.modoUsoService.obterModoAtual(),
    ]);
    const departamentos = (await this.contaAtual.departamentosDe(acesso)).map(({ id }) => id);
    const comDocumentos = departamentos.filter((id) => temNoDepartamento(acesso, 'VISUALIZAR', id));
    const comFila =
      modoUso === MODO_USO.RED
        ? []
        : comDocumentos.filter((id) => temNoDepartamento(acesso, 'CLASSIFICAR', id));
    const [vencidos, paraClassificar] = await Promise.all([
      this.dashboardRepository.countVencidosPorDepartamento(acesso, comDocumentos),
      this.dashboardRepository.countPendentesClassificacaoPorDepartamento(acesso, comFila),
    ]);
    return departamentos.map((departamentoId) => ({
      departamentoId,
      vencidos: vencidos.get(departamentoId) ?? null,
      paraClassificar: paraClassificar.get(departamentoId) ?? null,
    }));
  }

  async getAdminSummary(user: JwtPayload): Promise<DashboardAdminSummaryResponseDto> {
    const acesso = await this.contaAtual.acesso(user);
    const [documentosPorDepartamento, totalUsuariosAtivos, totalDepartamentos] =
      await Promise.all([
        this.dashboardRepository.countPorDepartamento(acesso),
        this.dashboardRepository.countUsuariosAtivos(),
        this.dashboardRepository.countDepartamentos(),
      ]);

    return new DashboardAdminSummaryResponseDto({
      documentosPorDepartamento,
      totalUsuariosAtivos,
      totalDepartamentos,
    });
  }

  // Só usado e contratado: plano e valores são do Super Admin.
  private async armazenamentoDaEmpresa(): Promise<ArmazenamentoEmpresa> {
    const [usadoBytes, assinatura] = await Promise.all([
      this.dashboardRepository.sumArmazenamentoEmpresaBytes(),
      this.subscriptionService.findSingletonOrNull(),
    ]);
    const contratadoGb = assinatura?.armazenamentoContratado ?? 0;
    return { usadoBytes, contratadoBytes: contratadoGb > 0 ? contratadoGb * BYTES_POR_GB : null };
  }

  // O repositório só retorna meses com pelo menos um documento criado (GROUP BY não
  // produz linha para contagem zero): os `meses` ausentes entram com total: 0.
  private fillMesesComZeros(
    meses: readonly string[],
    rows: readonly DashboardDocumentosPorMesRow[],
  ): DashboardDocumentosPorMes[] {
    const totalPorMes = new Map(rows.map((row) => [row.mes, row.total]));
    return meses.map((mes) => ({
      mes,
      total: totalPorMes.get(mes) ?? 0,
    }));
  }

  // As últimas `count` chaves 'YYYY-MM', até o mês atual em São Paulo.
  private lastMonthKeys(count: number): string[] {
    const [ano = 0, mes = 1] = hojeNoFusoDaInstancia().split('-').map(Number);
    return Array.from({ length: count }, (_, i) =>
      new Date(Date.UTC(ano, mes - count + i, 1)).toISOString().slice(0, 7),
    );
  }
}
