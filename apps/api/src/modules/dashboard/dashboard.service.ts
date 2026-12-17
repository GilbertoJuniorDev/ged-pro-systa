import { Inject, Injectable } from '@nestjs/common';
import type { DashboardDocumentosPorMes } from '@ged/types';
import type { JwtPayload } from '@ged/types';
import { MODO_USO } from '@ged/database';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { ModoUsoService } from '../modo-uso/modo-uso.service';
import { resolveAccessScope } from '../documents/access-scope';
import { DASHBOARD_REPOSITORY } from './interfaces/dashboard-repository.interface';
import type {
  DashboardDocumentosPorMesRow,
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

@Injectable()
export class DashboardService {
  constructor(
    @Inject(DASHBOARD_REPOSITORY)
    private readonly dashboardRepository: IDashboardRepository,
    private readonly userDepartmentsService: UserDepartmentsService,
    private readonly modoUsoService: ModoUsoService,
  ) {}

  async getSummary(user: JwtPayload): Promise<DashboardSummaryResponseDto> {
    const [scope, { modoUso }] = await Promise.all([
      resolveAccessScope(user, this.userDepartmentsService),
      this.modoUsoService.obterModoAtual(),
    ]);
    const since = this.firstDayOfMonthsAgo(MESES_HISTORICO - 1);

    const [
      totalArquivos,
      totalDocumentos,
      armazenamentoTotalBytes,
      documentosPorNivelAcesso,
      criadosPorMes,
    ] = await Promise.all([
      this.dashboardRepository.countArquivos(scope),
      this.dashboardRepository.countTotal(scope),
      this.dashboardRepository.sumArmazenamentoBytes(scope),
      this.dashboardRepository.countByNivelAcesso(scope),
      this.dashboardRepository.countCriadosPorMes(scope, since),
    ]);
    const comuns = {
      totalArquivos,
      totalDocumentos,
      armazenamentoTotalBytes,
      documentosPorNivelAcesso,
      documentosCriadosPorMes: this.fillMesesComZeros(criadosPorMes),
    };

    if (modoUso === MODO_USO.RED) {
      return new DashboardSummaryRedResponseDto({
        ...comuns,
        documentosVencidos: await this.dashboardRepository.countVencidos(scope),
        // KPI "Confidenciais": tudo que não é Público (Restrito + Sigiloso).
        documentosConfidenciais: documentosPorNivelAcesso.restrito + documentosPorNivelAcesso.sigiloso,
      });
    }

    const [
      documentosPendentesClassificacao,
      documentosAptosTransferencia,
      documentosAguardandoDestinacao,
      documentosPorFase,
      documentosPorDestinacaoFinal,
    ] = await Promise.all([
      this.dashboardRepository.countPendentesClassificacao(scope),
      this.dashboardRepository.countAptosTransferencia(scope),
      this.dashboardRepository.countAguardandoDestinacao(scope),
      this.dashboardRepository.countByFase(scope),
      this.dashboardRepository.countByDestinacaoFinal(scope),
    ]);
    return new DashboardSummaryGedResponseDto({
      ...comuns,
      documentosPendentesClassificacao,
      documentosAptosTransferencia,
      documentosAguardandoDestinacao,
      documentosPorFase,
      documentosPorDestinacaoFinal,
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
