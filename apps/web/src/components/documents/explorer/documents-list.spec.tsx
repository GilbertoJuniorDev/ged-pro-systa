import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import { DocumentsPageClient } from '@/app/(dashboard)/documents/_components/documents-page-client';
import { comPerfil, perfilCom } from '../../../../test/perfil';

// A tela e os hooks de verdade: só a sessão, a URL e a rede são simuladas.
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
  usePathname: () => '/documents',
  useSearchParams: jest.fn(),
}));
jest.mock('@/lib/api-client', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const FIN = { id: 'b7f1a1de-0000-4000-8000-000000000001', nome: 'Financeiro' };
const CLASSE = { id: 'b7f1a1de-0000-4000-8000-000000000002', codigo: '010', nome: 'Pessoal', isActive: true, folha: true, departamentoIds: [] };
const DOSSIE = {
  id: 'b7f1a1de-0000-4000-8000-000000000003', nome: 'Processo 1', status: 'ABERTO', departamentoId: FIN.id,
  arquivoId: 'a1', classeId: null, documentsCount: 0, acoes: ['CLASSIFICAR'],
};
const DOCUMENTO = {
  id: 'doc-1', nome: 'Contrato', validade: null, vencido: false, acoes: ['CLASSIFICAR', 'EDITAR_DOCUMENTOS', 'MUDAR_DEPARTAMENTO'], nivelAcesso: 'PUBLICO',
  departamentoId: FIN.id, classeId: null, classe: null, dossieId: null, dossie: null, fase: 'CORRENTE',
  numeroProtocolo: '2026/000001', arquivoNome: 'c.pdf', arquivoTamanho: 10, exclusaoPendente: null,
};
const TOTAIS = { total: 45, validos: 38, vencidos: 7, confidenciais: 12, usaClasse: false };

const get = jest.mocked(apiClient.get);
const post = jest.mocked(apiClient.post);
const replace = jest.fn();
const replaceState = jest.spyOn(window.history, 'replaceState').mockImplementation(() => undefined);
let respostas: Record<string, unknown>;

function abrir(search: string, modoUso: 'RED' | 'GED' = 'GED') {
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams(search));
  (useSession as jest.Mock).mockReturnValue({
    data: {
      user: { id: 'u1', accessToken: 't', modoUso, departamentoAtivo: FIN },
    },
    status: 'authenticated',
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DocumentsPageClient />
    </QueryClientProvider>,
    comPerfil(perfilCom([FIN])),
  );
}

/** Filtros da última consulta a um recurso. */
function consulta(recurso: string): Record<string, string> {
  const urls = get.mock.calls.map(([path]) => new URL(path, 'http://ged.local'));
  const ultima = urls.filter(({ pathname }) => pathname === recurso).at(-1);
  return Object.fromEntries(ultima?.searchParams ?? []);
}

const indicador = (nome: string) =>
  within(screen.getByRole('region', { name: 'Indicadores dos documentos' })).getByRole('link', {
    name: new RegExp(`^${nome}`),
  });

beforeEach(() => {
  jest.clearAllMocks();
  Element.prototype.scrollIntoView = jest.fn();
  (useRouter as jest.Mock).mockReturnValue({ push: jest.fn(), replace });
  respostas = {
    '/documents': { data: [DOCUMENTO], total: 45, page: 1, limit: 20 },
    '/documents/indicadores': TOTAIS,
    '/dossies': { data: [DOSSIE], total: 1, page: 1, limit: 20 },
    '/classes': [CLASSE],
    '/departments': [FIN],
  };
  get.mockImplementation((path) => {
    const { pathname } = new URL(path, 'http://ged.local');
    return Promise.resolve(respostas[pathname] ?? { data: [], total: 0, page: 1, limit: 20 });
  });
  post.mockResolvedValue({ dossiesClassificados: 0, documentosClassificados: 1, itensNaoClassificados: [] });
});

describe('Indicadores dos documentos', () => {
  it('mostra os totais da API, e não os da página, sem pedir página nem limite', async () => {
    abrir('view=documentos&page=2');

    expect(await screen.findByText('45')).toBeInTheDocument();
    expect(indicador('Válidos')).toHaveTextContent('38');
    expect(indicador('Vencidos')).toHaveTextContent('7');
    expect(indicador('Confidenciais')).toHaveTextContent('12');
    expect(consulta('/documents/indicadores')).toEqual({ departamentoId: FIN.id });
  });

  it('cada um leva à lista filtrada, mantendo busca e demais filtros e voltando à página 1', () => {
    abrir('view=documentos&q=nota&fase=CORRENTE&page=3');

    expect(indicador('Vencidos')).toHaveAttribute(
      'href',
      '/documents?view=documentos&q=nota&fase=CORRENTE&validade=VENCIDOS',
    );
    expect(indicador('Confidenciais')).toHaveAttribute(
      'href',
      '/documents?view=documentos&q=nota&fase=CORRENTE&conf=CONFIDENCIAIS',
    );
    expect(screen.getByText(/Cada total é o número de documentos que a lista mostra/)).toBeInTheDocument();
  });

  it('o endereço filtrado filtra a lista, e o indicador ativo tira o filtro', () => {
    abrir('view=documentos&validade=VENCIDOS&conf=CONFIDENCIAIS');

    const filtros = { departamentoId: FIN.id, validade: 'VENCIDOS', nivelAcesso: 'RESTRITO,SIGILOSO' };
    expect(consulta('/documents')).toEqual({ ...filtros, page: '1', limit: '20' });
    expect(consulta('/documents/indicadores')).toEqual(filtros);
    expect(indicador('Vencidos')).toHaveAttribute('aria-current', 'true');
    expect(indicador('Vencidos')).toHaveAttribute('href', '/documents?view=documentos&conf=CONFIDENCIAIS');
  });

  it('avisa quando os totais não carregam, sem esconder a lista', async () => {
    get.mockImplementation((path) =>
      path.startsWith('/documents/indicadores')
        ? Promise.reject(new Error('falhou'))
        : Promise.resolve(respostas[new URL(path, 'http://ged.local').pathname] ?? []),
    );
    abrir('view=documentos');

    expect(await screen.findByText('Erro ao carregar os totais.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Contrato' })).toBeInTheDocument();
  });
});

describe('Filtros dos documentos', () => {
  const filtro = (nome: string) => screen.queryByRole('button', { name: nome });

  it('tem Dossiê, Classe, Nível de acesso e Fase no GED', () => {
    abrir('view=documentos');
    for (const nome of ['Dossiê', 'Classe', 'Nível de acesso', 'Fase']) expect(filtro(nome)).toBeInTheDocument();
  });

  it('não tem Fase no RED, e ignora a do endereço', async () => {
    abrir('view=documentos&fase=CORRENTE', 'RED');
    await screen.findByRole('link', { name: 'Contrato' });
    expect(filtro('Fase')).not.toBeInTheDocument();
    expect(filtro('Classe')).not.toBeInTheDocument();
    expect(consulta('/documents')).not.toHaveProperty('fase');
  });

  it('no RED, Categoria depende do que a API diz, e não dos documentos desta página', async () => {
    respostas['/documents/indicadores'] = { ...TOTAIS, usaClasse: true };
    abrir('view=documentos&page=2', 'RED'); // a página não tem nenhum documento com Classe
    expect(await screen.findByRole('columnheader', { name: 'Categoria' })).toBeInTheDocument();
    expect(filtro('Categoria')).toBeInTheDocument();
  });

  it('escolher um Dossiê filtra pelo endereço e volta à página 1', async () => {
    abrir('view=documentos&page=2');
    fireEvent.click(screen.getByRole('button', { name: 'Dossiê' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Processo 1' }));
    expect(replaceState).toHaveBeenCalledWith(null, '', `/documents?view=documentos&filtroDossie=${DOSSIE.id}`);
  });

  it('Limpar filtros tira todos, e mantém a busca', () => {
    abrir(`view=documentos&q=nota&filtroDossie=${DOSSIE.id}&classe=${CLASSE.id}&fase=CORRENTE&conf=RESTRITO&validade=VALIDOS`);
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(replaceState).toHaveBeenCalledWith(null, '', '/documents?view=documentos&q=nota');
  });

  it('em Avulsos, a lista e os totais usam o mesmo escopo, sem filtro de Dossiê', () => {
    abrir('view=avulsos');
    const escopo = { departamentoId: FIN.id, semDossie: 'true', incluirSemDepartamento: 'true' };
    expect(consulta('/documents')).toEqual({ ...escopo, page: '1', limit: '20' });
    expect(consulta('/documents/indicadores')).toEqual(escopo);
    expect(filtro('Dossiê')).not.toBeInTheDocument();
  });
});

describe('Classificar na linha', () => {
  async function classificar() {
    fireEvent.click(await screen.findByRole('button', { name: /^Classificar: / }));
    const janela = screen.getByRole('dialog');
    expect(within(janela).getByRole('button', { name: 'Classificar' })).toBeDisabled();
    fireEvent.click(within(janela).getByRole('button', { name: 'Classe' }));
    fireEvent.click(screen.getByRole('option', { name: '010 — Pessoal' }));
    fireEvent.click(within(janela).getByRole('button', { name: 'Classificar' }));
    await waitFor(() => expect(janela).not.toBeInTheDocument());
  }

  it('classifica o documento avulso e, sem departamento, diz que ele vai para o ativo', async () => {
    respostas['/documents'] = { data: [{ ...DOCUMENTO, departamentoId: null }], total: 1, page: 1, limit: 20 };
    abrir('view=avulsos');
    fireEvent.click(await screen.findByRole('button', { name: 'Classificar: Contrato' }));
    expect(screen.getByText(/ele vai para Financeiro, o Departamento ativo/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    await classificar();
    expect(post).toHaveBeenCalledWith(
      '/classificar-documentos',
      { classeId: CLASSE.id, dossieIds: [], documentIds: ['doc-1'], departamentoId: FIN.id },
      expect.anything(),
    );
  });

  it('classifica o Dossiê avulso', async () => {
    respostas['/dossies'] = { data: [{ ...DOSSIE, arquivoId: null }], total: 1, page: 1, limit: 20 };
    abrir('view=avulsos&avulsos=dossies');
    await classificar();
    expect(post).toHaveBeenCalledWith(
      '/classificar-documentos',
      { classeId: CLASSE.id, dossieIds: [DOSSIE.id], documentIds: [] },
      expect.anything(),
    );
  });
});

describe('Trilha', () => {
  const trilha = () =>
    within(screen.getByRole('navigation', { name: 'Trilha de navegação' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);

  it('entrar num item limpa a busca, mesmo a digitada que ainda não foi para o endereço', () => {
    abrir('view=documentos');
    const busca = screen.getByPlaceholderText(/^Buscar por nome/);
    fireEvent.change(busca, { target: { value: 'nota' } });
    expect(busca).toHaveValue('nota');

    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams(`view=documentos&dossie=${DOSSIE.id}`));
    fireEvent.change(busca, { target: { value: 'notas' } }); // nova renderização, já dentro do Dossiê
    expect(busca).toHaveValue('');
  });

  it('diz a aba em que se está', () => {
    abrir('view=documentos');
    expect(trilha()).toEqual(['Acervo', 'Documentos']);
  });

  it('num Dossiê, mostra o Arquivo dele e volta à aba com os filtros', async () => {
    respostas[`/dossies/${DOSSIE.id}`] = DOSSIE;
    respostas['/arquivos/a1'] = { id: 'a1', codigo: 'FIN-1', nome: 'Contratos', departamentoId: FIN.id, departamentosAdicionais: [] };
    abrir(`view=documentos&validade=VENCIDOS&dossie=${DOSSIE.id}`);

    await waitFor(() => expect(trilha()).toEqual(['Acervo', 'Documentos', 'FIN-1 — Contratos', 'Processo 1']));
    const nav = within(screen.getByRole('navigation', { name: 'Trilha de navegação' }));
    expect(nav.getByRole('link', { name: 'Documentos' })).toHaveAttribute(
      'href',
      '/documents?view=documentos&validade=VENCIDOS',
    );
    expect(nav.getByRole('link', { name: 'FIN-1 — Contratos' })).toHaveAttribute(
      'href',
      '/documents?view=documentos&validade=VENCIDOS&arquivo=a1',
    );
  });
});
