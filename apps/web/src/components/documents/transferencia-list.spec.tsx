import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import { TransferenciaList } from './transferencia-list';
import { comPerfil, perfilCom } from '../../../test/perfil';

const replace = jest.fn();
const replaceState = jest.spyOn(window.history, 'replaceState').mockImplementation(() => undefined);
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/documents/transferencias',
  useSearchParams: jest.fn(),
}));
jest.mock('@/lib/api-client', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));

const get = jest.mocked(apiClient.get);
const post = jest.mocked(apiClient.post);
const CLASSE = { id: 'b7f1a1de-0000-4000-8000-000000000002', codigo: '010', nome: 'Pessoal' };
const doc = (nome: string, outros: object = {}) => ({
  id: nome,
  nome,
  numeroProtocolo: `2026/${nome}`,
  aptoTransferencia: false,
  temporalidadeId: 't1',
  departamentoId: 'dept-fin',
  classe: CLASSE,
  dossieId: null,
  dossie: null,
  acoes: ['CLASSIFICAR', 'TRANSFERIR_RECOLHER'],
  faseDesde: '2026-01-01',
  vencimentoCorrente: '2026-06-01T00:00:00.000Z',
  ...outros,
});

let documentos: ReturnType<typeof doc>[];

const FIN = { id: 'dept-fin', nome: 'Financeiro' };

function abrir(search = '') {
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams(search));
  (useSession as jest.Mock).mockReturnValue({
    data: {
      user: {
        accessToken: 't',
        modoUso: 'GED',
        departamentoAtivo: FIN,
      },
    },
    status: 'authenticated',
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TransferenciaList />
    </QueryClientProvider>,
    comPerfil(perfilCom([FIN])),
  );
}

const consultas = () =>
  get.mock.calls
    .filter(([path]) => path.startsWith('/documents?'))
    .map(([path]) => new URL(path, 'http://ged.local').searchParams);
const linha = (nome: string) => screen.findByRole('row', { name: new RegExp(nome) });
const indicador = (nome: string) =>
  within(screen.getByRole('region', { name: 'Indicadores de transferência' })).getByRole('link', {
    name: new RegExp(nome),
  });

beforeEach(() => {
  jest.clearAllMocks();
  documentos = [doc('Nota 1', { aptoTransferencia: true }), doc('Nota 2')];
  // 24 aptos ao todo, um deles nesta página; 60 em Fase Corrente.
  get.mockImplementation((path) => {
    const query = new URL(path, 'http://ged.local').searchParams;
    if (path === '/classes') return Promise.resolve([{ ...CLASSE, folha: true, isActive: true, departamentoIds: [] }]);
    if (!path.startsWith('/documents?')) return Promise.resolve([]);
    const soAptos = query.get('aptoTransferencia') === 'true';
    return Promise.resolve({
      data: documentos.filter((d) => !soAptos || d.aptoTransferencia),
      total: soAptos ? 24 : 60,
      page: Number(query.get('page') ?? 1),
      limit: 20,
    });
  });
});

describe('TransferenciaList', () => {
  it('aberta pelo atalho do Dashboard, lista só os aptos, com o total deles', async () => {
    abrir('aptos=1');

    expect(await screen.findByText('24 documentos · Página 1 de 2')).toBeInTheDocument();
    expect(screen.queryByText('Nota 2')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Mostrar apenas aptos' })).toBeChecked();
    expect(indicador('Aptos')).toHaveTextContent('24');
    expect(indicador('Aptos')).toHaveAttribute('aria-current', 'true');
    expect(indicador('Em Fase Corrente')).toHaveTextContent('60');
  });

  it('sem o filtro, os totais são da lista inteira, e não da página', async () => {
    abrir();

    expect(await screen.findByText('60 documentos · Página 1 de 3')).toBeInTheDocument();
    await waitFor(() => expect(indicador('Aptos')).toHaveTextContent('24'));
    expect(indicador('Em Fase Corrente')).toHaveTextContent('60');
    expect(indicador('Aptos')).toHaveAttribute('href', '/documents/transferencias?aptos=1');
  });

  it('guarda os filtros no endereço, e trocar um deles volta à primeira página', async () => {
    abrir('page=2');
    await linha('Nota 2');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar apenas aptos' }));
    expect(replaceState).toHaveBeenLastCalledWith(null, '', '/documents/transferencias?aptos=1');
    fireEvent.click(screen.getByRole('button', { name: 'Classe' }));
    fireEvent.click(await screen.findByRole('option', { name: '010 — Pessoal' }));
    expect(replaceState).toHaveBeenLastCalledWith(null, '', `/documents/transferencias?classe=${CLASSE.id}`);
  });

  it('a Classe do endereço vale para a lista e para os totais', async () => {
    abrir(`classe=${CLASSE.id}&aptos=1&page=2`);
    await linha('Nota 1');

    expect(consultas()).toHaveLength(3);
    for (const query of consultas()) {
      // O compartilhado se transfere no departamento dono.
      expect(query.get('soDoDono')).toBe('true');
      expect(query.get('classeId')).toBe(CLASSE.id);
      expect(query.get('fase')).toBe('CORRENTE');
      expect(query.get('departamentoId')).toBe('dept-fin');
    }
    expect(consultas().filter((query) => query.get('page') === '2')).toHaveLength(1);
    expect(screen.queryByRole('columnheader', { name: 'Departamento' })).not.toBeInTheDocument();
  });

  it('mostra as datas no dia certo, em qualquer fuso', async () => {
    abrir();

    const nota = await linha('Nota 1');
    expect(nota).toHaveTextContent('01/01/2026');
    expect(nota).toHaveTextContent('01/06/2026');
  });

  it('sem Classe: aparece, diz o que falta, não transfere e pode ser classificado', async () => {
    documentos = [
      doc('Avulso solto', { classe: null, temporalidadeId: null, vencimentoCorrente: null }),
      doc('Em processo', {
        classe: null, temporalidadeId: null, vencimentoCorrente: null, dossieId: 'p1', dossie: { id: 'p1', nome: 'Processo 9' },
      }),
    ];
    post.mockResolvedValue({ dossiesClassificados: 1, documentosClassificados: 0, itensNaoClassificados: [] });
    abrir();

    const solto = await linha('Avulso solto');
    expect(solto).toHaveTextContent('Classifique para transferir');
    expect(within(solto).queryByRole('button', { name: /Transferir/ })).not.toBeInTheDocument();
    expect(within(solto).getByRole('button', { name: 'Classificar: Avulso solto' })).toBeEnabled();

    // Em Dossiê, a Classe é a do Dossiê: é ele que recebe.
    fireEvent.click(screen.getByRole('button', { name: 'Classificar dossiê: Em processo' }));
    const janela = screen.getByRole('dialog', { name: 'Classificar dossiê' });
    expect(janela).toHaveAccessibleDescription('"Processo 9"');
    fireEvent.click(within(janela).getByRole('button', { name: 'Classe' }));
    fireEvent.click(within(janela).getByRole('option', { name: '010 — Pessoal' }));
    fireEvent.click(within(janela).getByRole('button', { name: 'Classificar' }));
    await waitFor(() =>
      expect(post.mock.calls[0]?.[1]).toEqual({ classeId: CLASSE.id, dossieIds: ['p1'], documentIds: [] }),
    );
  });

  it('Classe sem Temporalidade: não transfere, e diz por quê', async () => {
    documentos = [doc('Sem prazo', { temporalidadeId: null, vencimentoCorrente: null })];
    abrir();

    const semPrazo = await linha('Sem prazo');
    expect(semPrazo).toHaveTextContent('A Classe não tem Temporalidade');
    expect(within(semPrazo).queryByRole('button')).not.toBeInTheDocument();
  });

  it('o que a pessoa vê e não pode transferir nem classificar aparece sem ação, e diz por quê', async () => {
    documentos = [
      doc('Nota 1', { aptoTransferencia: true, acoes: ['CLASSIFICAR'] }),
      doc('Solto', { classe: null, temporalidadeId: null, acoes: ['TRANSFERIR_RECOLHER'] }),
      doc('Nota 2'),
    ];
    abrir();

    const nota = await linha('Nota 1');
    expect(within(nota).queryByRole('button')).not.toBeInTheDocument();
    expect(nota).toHaveTextContent('Você não pode transferir este documento.');
    const solto = await linha('Solto');
    expect(within(solto).queryByRole('button')).not.toBeInTheDocument();
    expect(solto).toHaveTextContent('Você não pode classificar este documento.');
    const livre = await linha('Nota 2');
    expect(within(livre).getByRole('button', { name: 'Transferir: Nota 2' })).toBeEnabled();
    expect(livre).not.toHaveTextContent('Você não pode');
  });

  it('diz o erro no lugar da lista', async () => {
    get.mockRejectedValue(new Error('fora do ar'));
    abrir();

    expect(await screen.findByText('Erro ao carregar documentos.')).toBeInTheDocument();
  });
});
