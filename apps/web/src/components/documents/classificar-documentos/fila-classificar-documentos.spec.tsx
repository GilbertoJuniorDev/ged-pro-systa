import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import type { PermissaoDoDepartamento } from '@ged/types';
import { apiClient, ApiError } from '@/lib/api-client';
import { FilaClassificarDocumentos } from './fila-classificar-documentos';
import { comPerfil, perfilCom } from '../../../../test/perfil';

// Só a sessão e a rede são simuladas.
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn() },
}));

const get = jest.mocked(apiClient.get);
const post = jest.mocked(apiClient.post);
const DEPT = 'dept-fin';

const classe = (id: string, codigo: string, nome: string, departamentoIds: string[]) => ({
  id, codigo, nome, departamentoIds, folha: true, isActive: true,
});
const dossie = (id: string, nome: string, outros: object = {}) => ({
  id, nome, departamentoId: DEPT, documentsCount: 3, impedimento: null, diasSemClasse: 5, ...outros,
});
const documento = (id: string, nome: string, outros: object = {}) => ({
  id, nome, departamentoId: DEPT, numeroProtocolo: `2026/${id}`, createdAt: '2026-12-10T12:00:00.000Z',
  impedimento: null, diasSemClasse: 12, ...outros,
});

type Item = ReturnType<typeof dossie> | ReturnType<typeof documento>;
let dossies: Item[];
let documentos: Item[];
let total: number | undefined;

function abrir(permissoes: readonly PermissaoDoDepartamento[] = ['CLASSIFICAR']) {
  jest.mocked(useSession).mockReturnValue({
    data: {
      user: {
        role: 'VIEWER',
        accessToken: 't',
        modoUso: 'GED',
        departamentoAtivo: { id: DEPT, nome: 'Financeiro' },
      },
    },
    status: 'authenticated',
  } as unknown as ReturnType<typeof useSession>);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FilaClassificarDocumentos />
    </QueryClientProvider>,
    comPerfil(perfilCom([{ id: DEPT, nome: 'Financeiro', permissoes }])),
  );
}

const marcar = async (nome: string) =>
  fireEvent.click(await screen.findByRole('checkbox', { name: `Selecionar ${nome}` }));

function escolherClasse(escopo: Pick<typeof screen, 'getByRole'> = screen) {
  fireEvent.click(escopo.getByRole('button', { name: 'Classe' }));
  fireEvent.click(escopo.getByRole('option', { name: '01.1 — Contratos' }));
}

const recusa = (...itens: { tipo: string; id: string; motivo: string }[]) =>
  new ApiError('recusado', 409, 'CONFLICT', { itensNaoClassificados: itens });

beforeEach(() => {
  jest.clearAllMocks();
  dossies = [dossie('p1', 'Processo 123')];
  documentos = [documento('d1', 'Contrato avulso')];
  total = undefined;
  get.mockImplementation((path) => {
    const { pathname, searchParams } = new URL(path, 'http://ged.local');
    if (pathname === '/classes') {
      return Promise.resolve([
        classe('contratos', '01.1', 'Contratos', [DEPT]),
        classe('rh', '01.2', 'Admissões', ['dept-rh']),
      ]);
    }
    const page = Number(searchParams.get('page') ?? 1);
    const todos = pathname.endsWith('/dossies') ? dossies : documentos;
    return Promise.resolve({
      data: todos.slice((page - 1) * 20, page * 20),
      total: total ?? todos.length,
      page,
      limit: 20,
    });
  });
});

describe('FilaClassificarDocumentos', () => {
  it('lista os Dossiês e os Documentos avulsos, com há quantos dias estão sem Classe', async () => {
    documentos = [
      documento('d1', 'Contrato avulso'),
      documento('d2', 'De ontem', { diasSemClasse: 1 }),
      documento('d3', 'De hoje', { diasSemClasse: 0 }),
    ];
    abrir();

    const avulsos = await screen.findByRole('region', { name: 'Documentos avulsos sem Classe' });
    const linha = await within(avulsos).findByRole('row', { name: /Contrato avulso/ });
    expect(linha).toHaveTextContent('2026/d1');
    expect(linha).toHaveTextContent('há 12 dias');
    expect(linha).toHaveTextContent('10/12/2026');
    expect(within(avulsos).getByRole('row', { name: /De ontem/ })).toHaveTextContent('há 1 dia');
    expect(within(avulsos).getByRole('row', { name: /De hoje/ })).toHaveTextContent('desde hoje');
    const processos = screen.getByRole('region', { name: 'Dossiês sem Classe' });
    expect(within(processos).getByRole('row', { name: /Processo 123/ })).toHaveTextContent('há 5 dias');
  });

  it('soma as duas filas inteiras, e não a página', async () => {
    total = 45;
    abrir();

    expect(await screen.findByText('45 dossiês e 45 documentos sem Classe em Financeiro: 90 no total.')).toBeInTheDocument();
  });

  it('classifica em lote e diz o que foi classificado', async () => {
    post.mockResolvedValue({ dossiesClassificados: 1, documentosClassificados: 1, itensNaoClassificados: [] });
    abrir();
    expect(screen.getByRole('button', { name: 'Classificar selecionados' })).toBeDisabled();
    await marcar('Processo 123');
    await marcar('Contrato avulso');
    expect(screen.getByRole('button', { name: 'Classificar 2 selecionados' })).toBeDisabled();
    escolherClasse();
    expect(screen.queryByRole('option', { name: '01.2 — Admissões' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Classificar 2 selecionados' }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/classificar-documentos',
        { classeId: 'contratos', dossieIds: ['p1'], documentIds: ['d1'] },
        expect.anything(),
      ),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('1 dossiê e 1 documento classificados'));
    expect(screen.getByRole('button', { name: 'Classificar selecionados' })).toBeDisabled();
  });

  it('leva ao Departamento ativo o Documento sem departamento, e avisa antes, mesmo de outra página', async () => {
    documentos = [
      documento('d0', 'Sem dono', { departamentoId: null }),
      ...Array.from({ length: 20 }, (_, i) => documento(`x${i}`, `Nota ${i}`)),
    ];
    post.mockResolvedValue({ dossiesClassificados: 0, documentosClassificados: 2, itensNaoClassificados: [] });
    abrir();

    expect(await screen.findByRole('row', { name: /Sem dono/ })).toHaveTextContent('Sem departamento');
    await marcar('Sem dono');
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Documentos avulsos sem Classe' })).getByRole('button', { name: 'Próxima' }),
    );
    await marcar('Nota 19');
    expect(
      screen.getByText('1 documento sem departamento vai para Financeiro, o Departamento ativo.'),
    ).toBeInTheDocument();
    escolherClasse();
    fireEvent.click(screen.getByRole('button', { name: 'Classificar 2 selecionados' }));

    await waitFor(() =>
      expect(post.mock.calls[0]?.[1]).toEqual({
        classeId: 'contratos', dossieIds: [], documentIds: ['d0', 'x19'], departamentoId: DEPT,
      }),
    );
  });

  it('não deixa escolher nem classificar o que o usuário não pode, e diz por quê', async () => {
    documentos = [
      documento('d1', 'Contrato avulso'),
      documento('d2', 'De outra pessoa', { departamentoId: null, impedimento: 'SEM_ALCANCE' }),
      documento('d3', 'De outro departamento', { impedimento: 'SEM_PERMISSAO' }),
    ];
    dossies = [dossie('p1', 'Processo 123', { impedimento: 'DOSSIE_ENCERRADO' })];
    abrir();

    const caixa = await screen.findByRole('checkbox', { name: 'Selecionar De outra pessoa' });
    expect(caixa).toBeDisabled();
    expect(caixa).toHaveAccessibleDescription(/só o classifica quem o protocolou/);
    expect(screen.getByRole('checkbox', { name: 'Selecionar De outro departamento' })).toHaveAccessibleDescription(
      'Você não pode classificar itens do departamento dele.',
    );
    expect(await screen.findByRole('checkbox', { name: 'Selecionar Processo 123' })).toHaveAccessibleDescription(
      'Dossiê encerrado: reabra-o para classificar.',
    );
    expect(screen.queryByRole('button', { name: 'Classificar: De outra pessoa' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos os Documentos avulsos' }));
    expect(screen.getByRole('button', { name: 'Classificar 1 selecionado' })).toBeInTheDocument();
  });

  it('do Dossiê parado pelos itens dele, não diz quais, quantos nem a Fase deles', async () => {
    documentos = [documento('d1', 'Avulso transferido', { impedimento: 'FORA_DA_CORRENTE' })];
    dossies = [dossie('p1', 'Processo 123', { impedimento: 'ITENS_DO_DOSSIE' })];
    abrir();

    expect(await screen.findByRole('checkbox', { name: 'Selecionar Processo 123' })).toHaveAccessibleDescription(
      'Este Dossiê guarda itens que não deixam mudar a Classe.',
    );
    expect(await screen.findByRole('checkbox', { name: 'Selecionar Avulso transferido' })).toHaveAccessibleDescription(
      'Já saiu da Fase Corrente: a Classe não pode mais mudar.',
    );
  });

  it('lote em que nada pôde ser classificado: diz por quê, guarda a seleção e a Classe, e deixa tirá-los', async () => {
    documentos = [documento('d1', 'Contrato avulso'), documento('d2', 'Já resolvido')];
    abrir();
    await marcar('Processo 123');
    await marcar('Contrato avulso');
    await marcar('Já resolvido');
    escolherClasse();
    post.mockRejectedValueOnce(
      recusa({ tipo: 'documento', id: 'd2', motivo: 'Documento não encontrado' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Classificar 3 selecionados' }));

    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('Nenhum item foi classificado.');
    expect(within(aviso).getByRole('listitem')).toHaveTextContent('Já resolvido: Documento não encontrado');
    expect(screen.getByRole('button', { name: 'Classificar 3 selecionados' })).toBeEnabled();
    expect(toast.error).not.toHaveBeenCalled();

    fireEvent.click(within(aviso).getByRole('button', { name: 'Tirar da seleção' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    post.mockResolvedValue({ dossiesClassificados: 1, documentosClassificados: 1, itensNaoClassificados: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Classificar 2 selecionados' }));
    await waitFor(() =>
      expect(post).toHaveBeenLastCalledWith(
        '/classificar-documentos',
        { classeId: 'contratos', dossieIds: ['p1'], documentIds: ['d1'] },
        expect.anything(),
      ),
    );
  });

  it('lote com um item proibido: classifica os outros, e só ele fica na seleção, com o motivo', async () => {
    documentos = [documento('d1', 'Contrato avulso'), documento('d2', 'De outro departamento')];
    post.mockResolvedValueOnce({
      dossiesClassificados: 1,
      documentosClassificados: 1,
      itensNaoClassificados: [{ tipo: 'documento', id: 'd2', motivo: 'Você não tem permissão para classificar documentos' }],
    });
    abrir();
    await marcar('Processo 123');
    await marcar('Contrato avulso');
    await marcar('De outro departamento');
    escolherClasse();
    fireEvent.click(screen.getByRole('button', { name: 'Classificar 3 selecionados' }));

    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('Parte do lote foi classificada. Este item ficou de fora:');
    expect(within(aviso).getByRole('listitem')).toHaveTextContent(
      'De outro departamento: Você não tem permissão para classificar documentos',
    );
    expect(toast.success).toHaveBeenCalledWith('1 dossiê e 1 documento classificados');
    expect(screen.getByRole('button', { name: 'Classificar 1 selecionado' })).toBeInTheDocument();

    fireEvent.click(within(aviso).getByRole('button', { name: 'Tirar da seleção' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Classificar selecionados' })).toBeDisabled();
  });

  it('outra falha: mostra o motivo e guarda a seleção e a Classe', async () => {
    abrir();
    await marcar('Processo 123');
    escolherClasse();
    post.mockRejectedValueOnce(new Error('Classe indisponível'));
    fireEvent.click(screen.getByRole('button', { name: 'Classificar 1 selecionado' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Classe indisponível');
    expect(screen.getByRole('button', { name: 'Classificar 1 selecionado' })).toBeEnabled();
  });

  it('classifica um item pela linha, e ele sai da seleção', async () => {
    documentos = [documento('d1', 'Contrato avulso'), documento('d2', 'Outro')];
    post.mockResolvedValue({ dossiesClassificados: 0, documentosClassificados: 1, itensNaoClassificados: [] });
    abrir();
    await marcar('Contrato avulso');
    await marcar('Outro');
    fireEvent.click(screen.getByRole('button', { name: 'Classificar: Outro' }));
    const janela = screen.getByRole('dialog', { name: 'Classificar documento' });
    escolherClasse(within(janela));
    fireEvent.click(within(janela).getByRole('button', { name: 'Classificar' }));

    await waitFor(() => expect(post.mock.calls[0]?.[1]).toEqual({ classeId: 'contratos', dossieIds: [], documentIds: ['d2'] }));
    expect(await screen.findByRole('button', { name: 'Classificar 1 selecionado' })).toBeInTheDocument();
  });

  it('mostra a fila vazia', async () => {
    dossies = [];
    documentos = [];
    abrir();

    expect(await screen.findByText('Nenhum Dossiê sem Classe.')).toBeInTheDocument();
    expect(await screen.findByText('Nenhum Documento avulso sem Classe.')).toBeInTheDocument();
  });

  it('sem a permissão "classificar", não mostra nem pede a fila', () => {
    abrir([]);

    expect(screen.getByText('Você não tem permissão para classificar documentos.')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });
});
