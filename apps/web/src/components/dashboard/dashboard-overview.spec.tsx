import { render, screen, within } from '@testing-library/react';
import type { DashboardSummaryGedDto, DashboardSummaryRedDto } from '@/types';
import { useDashboardAdminSummary, useDashboardSummary } from '@/hooks/use-dashboard';
import { useDocuments } from '@/hooks/use-documents';
import { DashboardOverview } from './dashboard-overview';

jest.mock('@/hooks/use-dashboard', () => ({
  useDashboardSummary: jest.fn(),
  useDashboardAdminSummary: jest.fn(),
}));
jest.mock('@/hooks/use-documents', () => ({ useDocuments: jest.fn() }));
jest.mock('@/hooks/use-active-department', () => ({
  useActiveDepartment: () => ({ departmentId: 'dept-fin' }),
}));
jest.mock('./dashboard-greeting', () => ({ DashboardGreeting: () => null }));
jest.mock('./recent-documents-list', () => ({ RecentDocumentsList: () => null }));
// Os gráficos (Recharts) têm specs próprios; aqui só importa quais aparecem.
jest.mock('./documentos-por-fase-chart', () => ({
  DocumentosPorFaseChart: () => <div>Gráfico de Fase</div>,
}));
jest.mock('./documentos-por-destinacao-chart', () => ({
  DocumentosPorDestinacaoChart: () => <div>Gráfico de Destinação</div>,
}));
jest.mock('./documentos-por-nivel-acesso-chart', () => ({
  DocumentosPorNivelAcessoChart: () => <div>Gráfico de Nível de acesso</div>,
}));
jest.mock('./documentos-por-mes-chart', () => ({
  DocumentosPorMesChart: () => <div>Gráfico por mês</div>,
}));
jest.mock('./documentos-por-departamento-chart', () => ({
  DocumentosPorDepartamentoChart: () => null,
}));

const mockUseDashboardSummary = useDashboardSummary as jest.Mock;

const comuns = {
  totalArquivos: 12,
  totalDocumentos: 340,
  armazenamentoTotalBytes: 2048,
  documentosPorNivelAcesso: { publico: 300, restrito: 30, sigiloso: 10 },
  documentosCriadosPorMes: [],
};

const resumoRed: DashboardSummaryRedDto = {
  ...comuns,
  modoUso: 'RED',
  documentosVencidos: 7,
  documentosConfidenciais: 40,
};

const resumoGed: DashboardSummaryGedDto = {
  ...comuns,
  modoUso: 'GED',
  itensPendentesClassificacao: 5,
  documentosAptosTransferencia: 3,
  documentosAguardandoDestinacao: 2,
  documentosPorFase: { corrente: 300, intermediaria: 30, permanente: 10 },
  documentosPorDestinacaoFinal: { guardaPermanente: 100, eliminacao: 240 },
};

function renderizarCom(resumo: DashboardSummaryRedDto | DashboardSummaryGedDto) {
  mockUseDashboardSummary.mockReturnValue({ isLoading: false, isError: false, data: resumo });
  render(<DashboardOverview />);
}

/** Valor exibido no cartão de KPI com o título dado. */
function valorDoKpi(titulo: string): string | null {
  const cartao = screen.getByText(titulo).closest('div.rounded-card');
  if (!(cartao instanceof HTMLElement)) throw new Error(`KPI "${titulo}" sem cartão`);
  return within(cartao).getByText(/^\d|B$/).textContent;
}

describe('DashboardOverview — KPIs conforme o Modo de uso', () => {
  beforeEach(() => {
    (useDashboardAdminSummary as jest.Mock).mockReturnValue({ data: undefined });
    (useDocuments as jest.Mock).mockReturnValue({ data: undefined, isLoading: false, isError: false });
  });

  it('lista como recentes só os documentos do Departamento ativo', () => {
    renderizarCom(resumoRed);

    expect(useDocuments).toHaveBeenCalledWith({ departamentoId: 'dept-fin', limit: 5 });
  });

  it('no RED mostra Arquivos, Documentos, Armazenamento, Vencidos e Confidenciais', () => {
    renderizarCom(resumoRed);

    expect(valorDoKpi('Arquivos')).toBe('12');
    expect(valorDoKpi('Documentos')).toBe('340');
    expect(screen.getByText('Armazenamento')).toBeInTheDocument();
    expect(valorDoKpi('Vencidos')).toBe('7');
    expect(valorDoKpi('Confidenciais')).toBe('40');
  });

  it('no RED não mostra KPIs nem gráficos de Fase, prazo e Destinação', () => {
    renderizarCom(resumoRed);

    expect(screen.queryByText('Pendentes de classificação')).not.toBeInTheDocument();
    expect(screen.queryByText('Aptos para transferência')).not.toBeInTheDocument();
    expect(screen.queryByText('Aguardando destinação')).not.toBeInTheDocument();
    expect(screen.queryByText('Gráfico de Fase')).not.toBeInTheDocument();
    expect(screen.queryByText('Gráfico de Destinação')).not.toBeInTheDocument();
    expect(screen.getByText('Gráfico de Nível de acesso')).toBeInTheDocument();
  });

  it('no GED mostra Arquivos, Documentos, Armazenamento e os KPIs do ciclo de vida', () => {
    renderizarCom(resumoGed);

    expect(valorDoKpi('Arquivos')).toBe('12');
    expect(valorDoKpi('Documentos')).toBe('340');
    expect(screen.getByText('Armazenamento')).toBeInTheDocument();
    expect(valorDoKpi('Pendentes de classificação')).toBe('5');
    expect(valorDoKpi('Aptos para transferência')).toBe('3');
    expect(valorDoKpi('Aguardando destinação')).toBe('2');
    expect(screen.queryByText('Vencidos')).not.toBeInTheDocument();
    expect(screen.queryByText('Confidenciais')).not.toBeInTheDocument();
    expect(screen.getByText('Gráfico de Fase')).toBeInTheDocument();
    expect(screen.getByText('Gráfico de Destinação')).toBeInTheDocument();
  });
});
