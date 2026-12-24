import type {
  ArmazenamentoEmpresa,
  DashboardClasseCount,
  DashboardNivelAcessoCounts,
  DashboardDestinacaoFinalCounts,
  DashboardDocumentosPorMes,
  DashboardFaseCounts,
  DashboardSummaryGedDto,
  DashboardSummaryRedDto,
  DashboardTipoDocumentalCount,
} from '@ged/types';
import { MODO_USO } from '@ged/database';

// O conjunto de KPIs depende do Modo de uso: no RED não há Fase, prazo nem Destinação.
export class DashboardSummaryRedResponseDto implements DashboardSummaryRedDto {
  readonly modoUso = MODO_USO.RED;
  readonly totalArquivos!: number;
  readonly totalDocumentos!: number;
  readonly armazenamentoTotalBytes!: number;
  readonly armazenamentoEmpresa!: ArmazenamentoEmpresa;
  readonly documentosVencidos!: number;
  readonly documentosConfidenciais!: number;
  readonly documentosPorTipoDocumental!: readonly DashboardTipoDocumentalCount[];
  readonly documentosSemTipoDocumental!: number;
  readonly documentosPorNivelAcesso!: DashboardNivelAcessoCounts;
  readonly documentosCriadosPorMes!: readonly DashboardDocumentosPorMes[];

  constructor(partial: Omit<DashboardSummaryRedDto, 'modoUso'>) {
    Object.assign(this, partial);
  }
}

export class DashboardSummaryGedResponseDto implements DashboardSummaryGedDto {
  readonly modoUso = MODO_USO.GED;
  readonly totalArquivos!: number;
  readonly totalDocumentos!: number;
  readonly armazenamentoTotalBytes!: number;
  readonly armazenamentoEmpresa!: ArmazenamentoEmpresa;
  readonly documentosVencidos!: number;
  readonly itensPendentesClassificacao!: number;
  readonly documentosAptosTransferencia!: number;
  readonly documentosAguardandoDestinacao!: number;
  readonly documentosPorFase!: DashboardFaseCounts;
  readonly documentosPorDestinacaoFinal!: DashboardDestinacaoFinalCounts;
  readonly documentosPorClasse!: readonly DashboardClasseCount[];
  readonly documentosSemClasse!: number;
  readonly documentosPorNivelAcesso!: DashboardNivelAcessoCounts;
  readonly documentosCriadosPorMes!: readonly DashboardDocumentosPorMes[];

  constructor(partial: Omit<DashboardSummaryGedDto, 'modoUso'>) {
    Object.assign(this, partial);
  }
}

export type DashboardSummaryResponseDto =
  | DashboardSummaryRedResponseDto
  | DashboardSummaryGedResponseDto;
