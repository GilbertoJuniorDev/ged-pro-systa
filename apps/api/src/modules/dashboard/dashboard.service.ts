import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { ArmazenamentoEmpresa, DashboardDocumentosPorMes } from '@ged/types';
import type { JwtPayload } from '@ged/types';
import { MODO_USO } from '@ged/database';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { ModoUsoService } from '../modo-uso/modo-uso.service';
import { resolveAccessScope } from '../documents/access-scope';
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
    private readonly userDepartmentsService: UserDepartmentsService,
    private readonly modoUsoService: ModoUsoService,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  // Com departamentoId, só o que é dele; sem, tudo o que o usuário vê.
  async getSummary(
    user: JwtPayload,
    departamentoId?: string,
  ): Promise<DashboardSummaryResponseDto> {
    const [accessScope, { modoUso }] = await Promise.all([
      resolveAccessScope(user, this.userDepartmentsService),
      this.modoUsoService.obterModoAtual(),
    ]);
    if (
      departamentoId !== undefined &&
      accessScope !== null &&
      !accessScope.userDepartamentoIds.includes(departamentoId)
    ) {
      throw new ForbiddenException('Você não tem acesso a este departamento');
    }
    const filtro: DashboardFiltro = { accessScope, departamentoId };
    const since = this.firstDayOfMonthsAgo(MESES_HISTORICO - 1);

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
      this.dashboardRepository.countCriadosPorMes(filtro, since),
    ]);
    const comuns = {
      totalArquivos,
      totalDocumentos,
      armazenamentoTotalBytes,
      armazenamentoEmpresa,
      documentosVencidos,
      documentosPorNivelAcesso,
      documentosCriadosPorMes: this.fillMesesComZeros(criadosPorMes),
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

  async getAdminSummary(): Promise<DashboardAdminSummaryResponseDto> {
    const [documentosPorDepartamento, totalUsuariosAtivos, totalDepartamentos] =
      await Promise.all([
        this.dashboardRepository.countPorDepartamento(),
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
  // produz linha para contagem zero). Aqui construímos a lista completa das últimas
  // MESES_HISTORICO chaves 'YYYY-MM' (incluindo o mês atual) e mesclamos com o
  // resultado esparso, preenchendo os meses ausentes com total: 0.
  private fillMesesComZeros(
    rows: readonly DashboardDocumentosPorMesRow[],
  ): DashboardDocumentosPorMes[] {
    const totalPorMes = new Map(rows.map((row) => [row.mes, row.total]));
    return this.lastMonthKeys(MESES_HISTORICO).map((mes) => ({
      mes,
      total: totalPorMes.get(mes) ?? 0,
    }));
  }

  private lastMonthKeys(count: number): string[] {
    const now = new Date();
    const keys: string[] = [];
    for (let i = count - 1; i >= 0; i--) {
      const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      keys.push(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`);
    }
    return keys;
  }

  private firstDayOfMonthsAgo(months: number): Date {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, 1));
  }
}
