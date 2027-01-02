import { ACOES_NO_ARQUIVO } from '@ged/types';
import type { ReactElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import { ArquivosPageClient } from '@/app/(dashboard)/documents/arquivos/_components/arquivos-page-client';
import { EliminacaoPageClient } from '@/app/(dashboard)/documents/eliminacao/_components/eliminacao-page-client';
import { ExclusoesPendentesPageClient } from '@/app/(dashboard)/documents/exclusoes-pendentes/_components/exclusoes-pendentes-page-client';
import { LixeiraPageClient } from '@/app/(dashboard)/documents/lixeira/_components/lixeira-page-client';
import { AvaliacaoPageClient } from '@/app/(dashboard)/documents/avaliacao/_components/avaliacao-page-client';
import { RecolhimentoPageClient } from '@/app/(dashboard)/documents/recolhimento/_components/recolhimento-page-client';
import { FilaClassificarDocumentos } from './classificar-documentos/fila-classificar-documentos';
import { CreateArquivoDialog } from './create-arquivo-dialog';
import { CreateDossieDialog } from './create-dossie-dialog';
import { DocumentsExplorer } from './explorer/documents-explorer';
import { TransferenciaList } from './transferencia-list';
import { comPerfil, perfilCom } from '../../../test/perfil';

// As telas e os hooks de verdade: só a sessão, a URL e a rede são simuladas.
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/documents',
  useSearchParams: jest.fn(),
}));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn() },
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };
const ARQUIVO = {
  id: 'a1', codigo: '1', nome: 'Geral', descricao: null, status: 'ABERTO', nivelAcesso: 'RESTRITO', suporte: 'DIGITAL',
  enderecamentoId: null, responsavel: null, dataAbertura: '2026-01-02', dataEncerramento: null, departamentoId: RH.id,
  departamentoNome: RH.nome, departamentosAdicionais: [], dossiesCount: 0, temDossies: false, acoes: ACOES_NO_ARQUIVO,
  createdAt: '2026-01-02T15:00:00Z', updatedAt: '2026-01-02T15:00:00Z',
};
const get = jest.mocked(apiClient.get);
const post = jest.mocked(apiClient.post);

let respostas: Record<string, unknown>;

function abrir(tela: ReactElement, search = '', departamentos = [FIN, RH]) {
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams(search));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{tela}</QueryClientProvider>, comPerfil(perfilCom(departamentos)));
}

/** Consultas feitas a um recurso, com os filtros enviados. */
function consultas(recurso: string): URLSearchParams[] {
  return get.mock.calls
    .map(([path]) => new URL(path, 'http://ged.local'))
    .filter(({ pathname }) => pathname === recurso)
    .map(({ searchParams }) => searchParams);
}

beforeEach(() => {
  jest.clearAllMocks();
  respostas = { '/departments': [FIN, RH], '/classes': [], '/users': [], '/enderecamentos': [], '/arquivos/responsaveis': [], '/arquivos/departamentos': [FIN, RH] };
  get.mockImplementation((path) => {
    const { pathname } = new URL(path, 'http://ged.local');
    return Promise.resolve(respostas[pathname] ?? { data: [], total: 0, page: 1, limit: 20 });
  });
  post.mockResolvedValue({});
  (useSession as jest.Mock).mockReturnValue({
    data: {
      user: {
        id: 'admin-1',
        permissoesDaEmpresa: ['ACESSAR_TODOS_DEPARTAMENTOS'],
        accessToken: 't',
        modoUso: 'GED',
        departamentoAtivo: FIN,
      },
    },
    status: 'authenticated',
  });
});

describe('Departamento ativo nas telas de trabalho, para um administrador', () => {
  it.each<[string, () => ReactElement, string, string[]]>([
    ['Acervo › Arquivos', () => <DocumentsExplorer />, 'view=arquivos', ['/arquivos']],
    ['Acervo › Dossiês', () => <DocumentsExplorer />, 'view=dossies', ['/dossies', '/arquivos']],
    ['Acervo › Documentos', () => <DocumentsExplorer />, 'view=documentos', ['/documents']],
    ['Acervo › Avulsos', () => <DocumentsExplorer />, 'view=avulsos', ['/documents']],
    ['Acervo › Dossiês avulsos', () => <DocumentsExplorer />, 'view=avulsos&avulsos=dossies', ['/dossies']],
    ['Acervo › Documentos do Dossiê', () => <DocumentsExplorer />, 'dossie=d1', ['/documents']],
    ['link antigo com ?depto=', () => <DocumentsExplorer />, 'view=documentos&depto=dept-rh', ['/documents']],
    ['Arquivos', () => <ArquivosPageClient />, '', ['/arquivos']],
    ['Transferências', () => <TransferenciaList />, '', ['/documents', '/atos/itens', '/atos']],
    ['Recolhimento', () => <RecolhimentoPageClient />, '', ['/atos/itens', '/atos']],
    ['Eliminação', () => <EliminacaoPageClient />, '', ['/eliminacao/itens', '/eliminacao/listagens']],
    ['Avaliação', () => <AvaliacaoPageClient aba="ELIMINACAO" />, '', ['/avaliacao']],
    ['Lixeira', () => <LixeiraPageClient />, '', ['/documents/lixeira']],
    ['Exclusões pendentes', () => <ExclusoesPendentesPageClient />, '', ['/documents/exclusoes-pendentes']],
    [
      'Classificar documentos',
      () => <FilaClassificarDocumentos />,
      '',
      ['/classificar-documentos/dossies', '/classificar-documentos/documentos'],
    ],
  ])('%s: lista só o departamento, sem filtro para outros', async (_tela, tela, search, recursos) => {
    respostas['/dossies/d1'] = { ...ARQUIVO, id: 'd1', departamentoId: FIN.id, departamentoNome: FIN.nome };
    abrir(tela(), search);

    for (const recurso of recursos) {
      await waitFor(() => expect(consultas(recurso)).not.toHaveLength(0));
      for (const filtros of consultas(recurso)) {
        expect(filtros.get('departamentoId')).toBe(FIN.id);
      }
    }
    expect(screen.queryByText('Todos os departamentos')).not.toBeInTheDocument();
  });

  it.each<[string, () => ReactElement, string, string, string | null]>([
    ['Acervo › Avulsos', () => <DocumentsExplorer />, 'view=avulsos', '/documents', 'true'],
    ['Acervo › Documentos do Dossiê', () => <DocumentsExplorer />, 'dossie=d1', '/documents', 'true'],
    ['Lixeira', () => <LixeiraPageClient />, '', '/documents/lixeira', 'true'],
    ['Exclusões pendentes', () => <ExclusoesPendentesPageClient />, '', '/documents/exclusoes-pendentes', 'true'],
    ['Classificar documentos', () => <FilaClassificarDocumentos />, '', '/classificar-documentos/documentos', 'true'],
    ['Classificar documentos, Dossiês', () => <FilaClassificarDocumentos />, '', '/classificar-documentos/dossies', null],
    ['Acervo › Documentos', () => <DocumentsExplorer />, 'view=documentos', '/documents', null],
  ])('%s: pede os Documentos sem departamento só onde eles aparecem', async (_tela, tela, search, recurso, esperado) => {
    respostas['/dossies/d1'] = { ...ARQUIVO, id: 'd1', departamentoId: FIN.id, departamentoNome: FIN.nome };
    abrir(tela(), search);

    await waitFor(() => expect(consultas(recurso)).toHaveLength(1));
    expect(consultas(recurso)[0]?.get('incluirSemDepartamento')).toBe(esperado);
  });

  it.each([
    ['dossiê', 'dossie=d1', '/dossies/d1', '/documents', '/documents/do-dossie/d1'],
    ['arquivo', 'arquivo=a1', '/arquivos/a1', '/dossies', '/dossies/do-arquivo/a1'],
  ])('abre um %s de outro departamento por ele mesmo, diz qual é, e não o procura no ativo', async (nome, search, item, lista, conteudo) => {
    respostas[item] = { ...ARQUIVO, id: search.split('=')[1], nome: 'Admissões', departamentosAdicionais: [] };
    abrir(<DocumentsExplorer />, search);

    expect(
      await screen.findByText(`Este ${nome} é de outro departamento: Recursos Humanos.`),
    ).toBeInTheDocument();
    await waitFor(() => expect(consultas(conteudo)).toHaveLength(1));
    expect(consultas(conteudo)[0]?.has('departamentoId')).toBe(false);
    expect(consultas(lista)).toHaveLength(0);
  });

  it('abre um arquivo compartilhado com o ativo, com os Dossiês do ativo, a quem não alcança o dono', async () => {
    respostas['/arquivos/a1'] = {
      ...ARQUIVO,
      departamentosAdicionais: [{ departamentoId: FIN.id, nome: FIN.nome, tipo: 'LEITURA' }],
    };
    abrir(<DocumentsExplorer />, 'arquivo=a1', [FIN]);

    await waitFor(() => expect(consultas('/dossies')).toHaveLength(1));
    expect(consultas('/dossies')[0]?.get('departamentoId')).toBe(FIN.id);
  });

  it('cria Arquivo e Dossiê no Departamento ativo, sem deixar escolher outro', async () => {
    (useSession as jest.Mock).mockReturnValue({
      data: {
        user: {
          id: 'admin-1',
          accessToken: 't',
          modoUso: 'RED',
          departamentoAtivo: RH,
        },
      },
      status: 'authenticated',
    });

    for (const [janela, botao, recurso] of [
      [<CreateArquivoDialog key="a" onClose={jest.fn()} />, 'Criar Arquivo', '/arquivos'],
      [<CreateDossieDialog key="d" onClose={jest.fn()} />, 'Criar Dossiê', '/dossies'],
    ] as const) {
      const { unmount } = abrir(janela);
      expect(screen.getByText('Recursos Humanos')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: 'Admissões' } });
      fireEvent.click(screen.getByRole('button', { name: botao }));
      await waitFor(() =>
        expect(post).toHaveBeenCalledWith(
          recurso,
          expect.objectContaining({ departamentoId: RH.id }),
          expect.anything(),
        ),
      );
      unmount();
    }
  });
});
