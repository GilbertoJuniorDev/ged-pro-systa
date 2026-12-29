import { render, screen, within } from '@testing-library/react';
import type { PermissaoDoDepartamento } from '@ged/types';
import type { DashboardSummaryGedDto, DashboardSummaryRedDto } from '@/types';
import { useDashboardSummary } from '@/hooks/use-dashboard';
import { useDocuments } from '@/hooks/use-documents';
import { useSession } from 'next-auth/react';
import { DashboardOverview } from './dashboard-overview';
import { comPerfil, perfilCom, TUDO_NO_DEPARTAMENTO } from '../../../test/perfil';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/hooks/use-dashboard', () => ({
  useDashboardSummary: jest.fn(),
}));
jest.mock('@/hooks/use-documents', () => ({ useDocuments: jest.fn() }));
jest.mock('@/hooks/use-active-department', () => ({
  useActiveDepartment: () => ({ departmentId: 'dept-fin' }),
}));
jest.mock('./dashboard-greeting', () => ({ DashboardGreeting: () => null }));
jest.mock('./recent-documents-list', () => ({
  RecentDocumentsList: ({ abreDetalhe }: { abreDetalhe: boolean }) => (
    <div>Recentes {abreDetalhe ? 'com' : 'sem'} link</div>
  ),
}));
// Os gráficos têm specs próprios; aqui só importa quais aparecem.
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
jest.mock('./documentos-por-classe-chart', () => ({
  DocumentosPorClasseChart: () => <div>Gráfico de Classe</div>,
}));
jest.mock('./documentos-por-tipo-documental-chart', () => ({
  DocumentosPorTipoDocumentalChart: () => <div>Gráfico de Tipo documental</div>,
}));

const mockUseDashboardSummary = useDashboardSummary as jest.Mock;

const GB = 1024 ** 3;

const comuns = {
  totalArquivos: 12,
  totalDocumentos: 1340,
  armazenamentoTotalBytes: 2048,
  armazenamentoEmpresa: { usadoBytes: 5 * GB, contratadoBytes: 50 * GB },
  documentosVencidos: 7,
  documentosPorNivelAcesso: { publico: 300, restrito: 30, sigiloso: 10 },
  documentosCriadosPorMes: [],
};

const resumoRed: DashboardSummaryRedDto = {
  ...comuns,
  modoUso: 'RED',
  documentosConfidenciais: 40,
  documentosPorTipoDocumental: [],
  documentosSemTipoDocumental: 0,
};

const resumoGed: DashboardSummaryGedDto = {
  ...comuns,
  modoUso: 'GED',
  itensPendentesClassificacao: 5,
  documentosAptosTransferencia: 3,
  documentosAguardandoDestinacao: 2,
  documentosPorFase: { corrente: 300, intermediaria: 30, permanente: 10 },
  documentosPorDestinacaoFinal: { guardaPermanente: 100, eliminacao: 240 },
  documentosPorClasse: [],
  documentosSemClasse: 0,
};

const FIN = { id: 'dept-fin', nome: 'Financeiro' };

/** O que a pessoa pode no Financeiro; nulo se não tem perfil nele. */
let permissoes: readonly PermissaoDoDepartamento[] | null;

function renderizarCom(resumo: DashboardSummaryRedDto | DashboardSummaryGedDto) {
  (useSession as jest.Mock).mockReturnValue({
    data: { user: { role: 'VIEWER', departamentoAtivo: permissoes && FIN } },
    status: 'authenticated',
  });
  mockUseDashboardSummary.mockReturnValue({ isPending: false, isError: false, data: resumo });
  render(<DashboardOverview />, comPerfil(perfilCom(permissoes ? [{ ...FIN, permissoes }] : [])));
}

const cartao = (nome: string) => screen.getByRole('listitem', { name: nome });
const graficos = () => screen.getAllByText(/^Gráfico/).map((grafico) => grafico.textContent);
const nomes = () => screen.getAllByRole('listitem').map((item) => item.getAttribute('aria-label'));
const atalho = (nome: string) => within(cartao(nome)).queryByRole('link')?.getAttribute('href') ?? null;

describe('DashboardOverview — KPIs conforme o Modo de uso', () => {
  beforeEach(() => {
    permissoes = TUDO_NO_DEPARTAMENTO;
    (useDocuments as jest.Mock).mockReturnValue({ data: undefined, isLoading: false, isError: false });
  });

  it('pede o resumo do Departamento ativo', () => {
    renderizarCom(resumoRed);

    expect(useDashboardSummary).toHaveBeenCalledWith('dept-fin');
  });

  it('lista como recentes só os documentos do Departamento ativo', () => {
    renderizarCom(resumoRed);

    expect(useDocuments).toHaveBeenCalledWith({ departamentoId: 'dept-fin', limit: 5 });
  });

  it('no RED mostra os cinco indicadores, cada um com a sua lista', () => {
    renderizarCom(resumoRed);

    expect(nomes()).toEqual(['Arquivos', 'Documentos', 'Armazenamento', 'Vencidos', 'Confidenciais']);
    expect(cartao('Arquivos')).toHaveTextContent('12');
    expect(cartao('Documentos')).toHaveTextContent('1.340');
    expect(cartao('Vencidos')).toHaveTextContent('7');
    expect(cartao('Confidenciais')).toHaveTextContent('40');
    expect(cartao('Confidenciais')).toHaveTextContent('Restritos e sigilosos');
    expect(Object.fromEntries(nomes().map((nome) => [nome, atalho(nome ?? '')]))).toEqual({
      Arquivos: '/documents/arquivos',
      Documentos: '/documents?view=documentos',
      Armazenamento: null,
      Vencidos: '/documents?view=documentos&validade=VENCIDOS',
      Confidenciais: '/documents?view=documentos&conf=CONFIDENCIAIS',
    });
  });

  it('no RED não mostra KPIs nem gráficos de Fase, prazo e Destinação', () => {
    renderizarCom(resumoRed);

    expect(screen.queryByText('Pendentes de classificação')).not.toBeInTheDocument();
    expect(screen.queryByText('Aptos para transferência')).not.toBeInTheDocument();
    expect(screen.queryByText('Aguardando destinação')).not.toBeInTheDocument();
    expect(screen.queryByText('Gráfico de Fase')).not.toBeInTheDocument();
    expect(screen.queryByText('Gráfico de Destinação')).not.toBeInTheDocument();
    expect(graficos()).toEqual(['Gráfico de Tipo documental', 'Gráfico de Nível de acesso', 'Gráfico por mês']);
  });

  it('no GED mostra os oito indicadores, e só Aguardando destinação e Armazenamento sem atalho', () => {
    renderizarCom(resumoGed);

    expect(nomes()).toEqual([
      'Arquivos',
      'Documentos',
      'Armazenamento',
      'Fase Corrente',
      'Pendentes de classificação',
      'Aptos para transferência',
      'Aguardando destinação',
      'Vencidos',
    ]);
    expect(cartao('Fase Corrente')).toHaveTextContent('300');
    expect(cartao('Fase Corrente')).toHaveTextContent('Documentos em uso frequente');
    expect(cartao('Pendentes de classificação')).toHaveTextContent('5');
    expect(cartao('Aptos para transferência')).toHaveTextContent('3');
    expect(cartao('Aguardando destinação')).toHaveTextContent('2');
    expect(cartao('Vencidos')).toHaveTextContent('7');
    expect(Object.fromEntries(nomes().map((nome) => [nome, atalho(nome ?? '')]))).toEqual({
      Arquivos: '/documents/arquivos',
      Documentos: '/documents?view=documentos',
      Armazenamento: null,
      'Fase Corrente': '/documents?view=documentos&fase=CORRENTE',
      'Pendentes de classificação': '/documents/classificar-documentos',
      'Aptos para transferência': '/documents/transferencias?aptos=1',
      'Aguardando destinação': null,
      Vencidos: '/documents?view=documentos&validade=VENCIDOS',
    });
    expect(graficos()).toEqual([
      'Gráfico de Fase',
      'Gráfico de Destinação',
      'Gráfico de Classe',
      'Gráfico de Nível de acesso',
      'Gráfico por mês',
    ]);
  });

  it('só oferece o atalho a quem abre a tela', () => {
    permissoes = ['VISUALIZAR'];
    renderizarCom(resumoGed);

    // As filas exigem CLASSIFICAR e TRANSFERIR_RECOLHER; os números continuam.
    expect(cartao('Pendentes de classificação')).toHaveTextContent('5');
    expect(atalho('Pendentes de classificação')).toBeNull();
    expect(cartao('Aptos para transferência')).toHaveTextContent('3');
    expect(atalho('Aptos para transferência')).toBeNull();
  });

  it('não oferece atalho nenhum a quem não abre o Acervo', () => {
    permissoes = null;
    renderizarCom(resumoGed);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(nomes()).toHaveLength(8);
  });

  it('com o departamento sem documentos, mantém os indicadores e convida a protocolar', () => {
    renderizarCom({ ...resumoGed, totalDocumentos: 0 });

    // Dossiês e documentos sem departamento podem esperar classificação mesmo assim.
    expect(cartao('Pendentes de classificação')).toHaveTextContent('5');
    expect(screen.getByRole('link', { name: 'Protocolar documento' })).toBeInTheDocument();
    expect(screen.queryByText('Gráfico de Fase')).not.toBeInTheDocument();
  });

  it('should not invite to register a document without the permission to register', () => {
    permissoes = ['VISUALIZAR'];
    renderizarCom({ ...resumoGed, totalDocumentos: 0 });

    expect(screen.getByText('Nenhum documento neste departamento ainda')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Protocolar documento' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Protocole/)).not.toBeInTheDocument();
  });

  it.each<[readonly PermissaoDoDepartamento[] | null, string]>([
    [['VISUALIZAR'], 'com'],
    [null, 'sem'],
  ])('should link the recent documents only when the person opens the Acervo: %j', (permitidas, esperado) => {
    permissoes = permitidas;
    renderizarCom(resumoGed);

    expect(screen.getByText(`Recentes ${esperado} link`)).toBeInTheDocument();
  });

  describe('Armazenamento', () => {
    const com = (usadoBytes: number, contratadoBytes: number | null) =>
      renderizarCom({ ...resumoGed, armazenamentoEmpresa: { usadoBytes, contratadoBytes } });

    it('diz que é da empresa inteira e quanto do contratado foi usado', () => {
      com(560 * GB, 1024 * GB);

      expect(cartao('Armazenamento')).toHaveTextContent('560 GB de 1 TB');
      expect(cartao('Armazenamento')).toHaveTextContent('Da empresa inteira');
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '55');
      expect(screen.queryByText(/comprar/i)).not.toBeInTheDocument();
    });

    it('não arredonda para 0% o que já tem uso', () => {
      com(8_700, 50 * GB);

      expect(cartao('Armazenamento')).toHaveTextContent('Menos de 1% do contratado');
    });

    it('sem limite contratado mostra só o usado, sem barra', () => {
      com(1.5 * GB, null);

      expect(cartao('Armazenamento')).toHaveTextContent('1,5 GB');
      expect(cartao('Armazenamento')).toHaveTextContent('Da empresa inteira');
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });

    it('acima do contratado diz isso em texto, com a barra cheia', () => {
      com(60 * GB, 50 * GB);

      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
      expect(cartao('Armazenamento')).toHaveTextContent('Acima do contratado');
    });
  });
});
