import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AcaoNaListagem, ListagemDto } from '@ged/types';
import { apiClient, ApiError } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { abrirTela } from '../../../../../../../test/gestao-documental';
import { ListagemPageClient } from './listagem-page-client';

let mockDisponivel = false;
jest.mock('@ged/types', () => ({
  ...jest.requireActual<object>('@ged/types'),
  get EXECUCAO_DE_ELIMINACAO_DISPONIVEL() {
    return mockDisponivel;
  },
}));
jest.mock('next-auth/react', () => ({
  useSession: () => jest.requireActual<{ SESSAO: unknown }>('../../../../../../../test/gestao-documental').SESSAO,
}));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn() },
}));
jest.mock('@/lib/download', () => ({ downloadFile: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const api = jest.mocked(apiClient);
const FISICO = {
  tipo: 'DOSSIE', id: 'd1', nome: 'Fornecedores 2019', classe: '020.1 — Contratos', dataInicial: '2019-01-01',
  dataFinal: '2019-12-31', documentos: 48, temSuporteFisico: true, metodoDescarte: null,
} as const;
const DIGITAL = { ...FISICO, tipo: 'DOCUMENTO', id: 'x1', nome: 'Nota 2018', documentos: 1, temSuporteFisico: false } as const;
const MONTADA: ListagemDto = {
  id: 'lst-3', numero: '03/2026', status: 'MONTADA', itens: [FISICO, DIGITAL], documentos: 49, montadaPorNome: 'Ana Reis',
  montadaEm: '2026-03-01T12:00:00Z', montadaPorVoce: false, decididaPorNome: null, decididaEm: null, motivoRecusa: null,
  editalPublicadoEm: null, editalAte: null, executadaPorNome: null, executadaEm: null, acoes: [],
};
const APROVADA = { status: 'APROVADA', decididaPorNome: 'Bruno Sá', decididaEm: '2026-03-02T12:00:00Z' } as const;
const EM_EDITAL = { ...APROVADA, status: 'EM_EDITAL', editalPublicadoEm: '2026-03-03', editalAte: '2026-04-02' } as const;
const EXECUTADA = {
  ...EM_EDITAL, status: 'EXECUTADA', executadaPorNome: 'Bruno Sá', executadaEm: '2026-04-03T12:00:00Z',
  itens: [{ ...FISICO, metodoDescarte: 'Fragmentação' }, DIGITAL],
} as const;

async function abrir(outros: Partial<ListagemDto> = {}) {
  api.get.mockResolvedValue({ ...MONTADA, ...outros });
  abrirTela(<ListagemPageClient id="lst-3" />);
  await screen.findByRole('heading', { name: 'Listagem de eliminação nº 03/2026' });
}

const acoes = () => screen.getByRole('group', { name: 'Ações da Listagem' });
const nomes = () => within(acoes()).queryAllByRole('button').map((botao) => botao.textContent);
const etapas = () => within(screen.getByRole('list', { name: 'Etapas da Eliminação' })).getAllByRole('listitem');
const clicar = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }));
const janela = () => within(screen.getByRole('dialog'));

beforeEach(() => {
  jest.clearAllMocks();
  mockDisponivel = false;
  api.post.mockResolvedValue(MONTADA);
});

describe('o que a Listagem mostra', () => {
  it('should show the copy of each item, and the way back', async () => {
    await abrir();
    expect(screen.getByRole('link', { name: 'Eliminação' })).toHaveAttribute('href', '/documents/eliminacao');

    const fisico = screen.getByRole('row', { name: /Fornecedores 2019/ });
    expect(fisico).toHaveTextContent('020.1 — Contratos');
    expect(fisico).toHaveTextContent('01/01/2019 a 31/12/2019');
    expect(fisico).toHaveTextContent('48 documentos');
    expect(fisico).toHaveTextContent('Tem itens em papel');
    expect(screen.getByRole('row', { name: /Nota 2018/ })).toHaveTextContent('Só digital');
  });

  it.each<[string, Partial<ListagemDto>, readonly string[]]>([
    ['MONTADA', {}, ['Concluída', 'Etapa atual', 'A fazer', 'A fazer']],
    ['APROVADA', APROVADA, ['Concluída', 'Concluída', 'Etapa atual', 'A fazer']],
    ['EM_EDITAL', EM_EDITAL, ['Concluída', 'Concluída', 'Etapa atual', 'A fazer']],
    ['EXECUTADA', EXECUTADA, ['Concluída', 'Concluída', 'Concluída', 'Concluída']],
  ])('should tell where it is in the four steps: %s', async (_status, outros, esperado) => {
    await abrir(outros);

    expect(etapas()).toHaveLength(4);
    etapas().forEach((etapa, i) => expect(etapa).toHaveTextContent(esperado[i] as string));
  });

  it('should tell who did each step, and until when the Edital goes', async () => {
    await abrir(EXECUTADA);

    const [montada, aprovada, edital, execucao] = etapas();
    expect(montada).toHaveTextContent('Ana Reis, em 01/03/2026');
    expect(aprovada).toHaveTextContent('Bruno Sá, em 02/03/2026');
    expect(edital).toHaveTextContent('De 03/03/2026 a 02/04/2026');
    expect(execucao).toHaveTextContent('Bruno Sá, em 03/04/2026');
    expect(screen.getByRole('row', { name: /Fornecedores 2019/ })).toHaveTextContent('Fragmentação');
  });

  it('should tell that the Edital was not required when it was executed without one', async () => {
    await abrir({ ...EXECUTADA, editalPublicadoEm: null, editalAte: null });

    expect(etapas()[2]).toHaveTextContent('Não exigido');
  });

  it.each<[Partial<ListagemDto>, RegExp]>([
    [{ status: 'RECUSADA', motivoRecusa: 'Falta a ata', decididaPorNome: 'Bruno Sá', decididaEm: '2026-03-02T12:00:00Z' }, /recusada.*Falta a ata.*voltaram/],
    [{ status: 'CANCELADA' }, /cancelada.*voltaram/],
  ])('should tell how it ended, in the place of the steps: %j', async (outros, texto) => {
    await abrir(outros);

    expect(screen.getByRole('note')).toHaveTextContent(texto);
    expect(screen.queryByRole('list', { name: 'Etapas da Eliminação' })).not.toBeInTheDocument();
  });

  it('should tell apart what does not exist from what failed', async () => {
    api.get.mockRejectedValue(new ApiError('não', 404, 'NOT_FOUND'));
    const { unmount } = abrirTela(<ListagemPageClient id="lst-3" />);
    expect(await screen.findByText('Listagem não encontrada.')).toBeInTheDocument();
    unmount();

    api.get.mockRejectedValue(new Error('fora do ar'));
    abrirTela(<ListagemPageClient id="lst-3" />);
    expect(await screen.findByText('Erro ao carregar a Listagem.')).toBeInTheDocument();
  });
});

describe('PDFs', () => {
  it.each<[string, Partial<ListagemDto>, readonly string[]]>([
    ['montada', {}, ['Listagem (PDF)']],
    ['em Edital', EM_EDITAL, ['Listagem (PDF)', 'Edital (PDF)']],
    ['executada', EXECUTADA, ['Listagem (PDF)', 'Edital (PDF)', 'Termo de Eliminação (PDF)']],
  ])('should offer the ones that exist when %s', async (_caso, outros, esperado) => {
    await abrir(outros);
    expect(screen.getAllByRole('button', { name: /\(PDF\)/ }).map((b) => b.textContent)).toEqual(esperado);
  });

  it('should download by the signed-in client', async () => {
    await abrir(EXECUTADA);
    clicar('Termo de Eliminação (PDF)');
    await waitFor(() =>
      expect(downloadFile).toHaveBeenCalledWith('/eliminacao/listagens/lst-3/pdf/termo', 't', 'termo-de-eliminacao-03-2026.pdf'),
    );
  });
});

describe('ações', () => {
  it('should offer only what the API allows', async () => {
    await abrir({ acoes: ['APROVAR', 'RECUSAR', 'CANCELAR'] });
    expect(nomes()).toEqual(['Aprovar', 'Recusar', 'Cancelar Listagem']);
  });

  it('should offer nothing when the API allows nothing', async () => {
    await abrir();
    expect(screen.queryByRole('group', { name: 'Ações da Listagem' })).not.toBeInTheDocument();
  });

  it.each(['MONTADA', 'APROVADA', 'EM_EDITAL'] as const)('should explain to who assembled it why the decision is not theirs: %s', async (status) => {
    await abrir({ status, montadaPorVoce: true, acoes: ['CANCELAR'] });

    expect(screen.getByText(/Você montou esta Listagem.*outra pessoa/)).toBeInTheDocument();
    expect(nomes()).toEqual(['Cancelar Listagem']);
  });

  it('should not explain that to the others, nor after the end', async () => {
    await abrir({ ...EXECUTADA, montadaPorVoce: true });
    expect(screen.queryByText(/Você montou esta Listagem/)).not.toBeInTheDocument();
  });

  it.each<[AcaoNaListagem, string, string, string, string]>([
    ['APROVAR', 'Aprovar', 'Aprovar a Listagem?', 'Aprovar', 'aprovar'],
    ['PUBLICAR_EDITAL', 'Publicar Edital', 'Publicar o Edital de ciência?', 'Publicar Edital', 'edital'],
    ['CANCELAR', 'Cancelar Listagem', 'Cancelar a Listagem?', 'Cancelar Listagem', 'cancelar'],
  ])('should ask before %s, and stay open if it fails', async (acao, botao, titulo, confirmar, rota) => {
    api.post.mockRejectedValueOnce(new Error('Falha simulada'));
    await abrir({ acoes: [acao] });
    clicar(botao);
    const pergunta = screen.getByRole('dialog', { name: titulo });
    const enviar = within(pergunta).getByRole('button', { name: confirmar });
    fireEvent.click(enviar);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(`/eliminacao/listagens/lst-3/${rota}`, undefined, { token: 't' }));
    await waitFor(() => expect(enviar).toBeEnabled());

    fireEvent.click(enviar);
    await waitFor(() => expect(pergunta).not.toBeInTheDocument());
  });

  it('should refuse only with a reason', async () => {
    await abrir({ acoes: ['RECUSAR'] });
    clicar('Recusar');
    const enviar = janela().getByRole('button', { name: 'Recusar Listagem' });
    fireEvent.change(janela().getByRole('textbox', { name: 'Motivo' }), { target: { value: '  ' } });
    expect(enviar).toBeDisabled();
    fireEvent.change(janela().getByRole('textbox', { name: 'Motivo' }), { target: { value: ' Falta a ata ' } });
    fireEvent.click(enviar);

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/eliminacao/listagens/lst-3/recusar', { motivo: 'Falta a ata' }, { token: 't' }),
    );
  });
});

describe('execução', () => {
  const AVISO = 'A execução da Eliminação ainda não está disponível nesta versão.';

  it('should be disabled, and tell why, while it is not available', async () => {
    await abrir({ ...EM_EDITAL, acoes: ['EXECUTAR'] });

    const executar = screen.getByRole('button', { name: 'Executar Eliminação' });
    expect(executar).toBeDisabled();
    expect(executar).toHaveAccessibleDescription(AVISO);
    fireEvent.click(executar);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should be open when it is available', async () => {
    mockDisponivel = true;
    await abrir({ ...EM_EDITAL, acoes: ['EXECUTAR'] });

    expect(screen.getByRole('button', { name: 'Executar Eliminação' })).toBeEnabled();
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
  });

  it('should ask for the number of the Listagem and the disposal of what is in paper', async () => {
    mockDisponivel = true;
    await abrir({ ...EM_EDITAL, acoes: ['EXECUTAR'] });
    clicar('Executar Eliminação');
    const executar = janela().getByRole('button', { name: 'Eliminar definitivamente' });
    const numero = janela().getByRole('textbox', { name: 'Digite 03/2026 para confirmar' });
    expect(janela().getByText(/não pode ser desfeita/)).toBeInTheDocument();

    fireEvent.change(numero, { target: { value: '03/2026' } });
    expect(executar).toBeDisabled(); // falta o descarte
    expect(janela().queryByRole('button', { name: /Nota 2018/ })).not.toBeInTheDocument(); // só digital
    fireEvent.click(janela().getByRole('button', { name: 'Descarte de Fornecedores 2019' }));
    fireEvent.click(janela().getByRole('option', { name: 'Fragmentação' }));
    fireEvent.change(numero, { target: { value: '04/2026' } });
    expect(executar).toBeDisabled(); // outro número
    fireEvent.change(numero, { target: { value: ' 03/2026 ' } });
    fireEvent.click(executar);

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/eliminacao/listagens/lst-3/executar',
        { confirmacao: '03/2026', descartes: [{ tipo: 'DOSSIE', id: 'd1', metodo: 'Fragmentação' }] },
        { token: 't' },
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('should apply one disposal to every item in paper', async () => {
    mockDisponivel = true;
    await abrir({ ...EM_EDITAL, acoes: ['EXECUTAR'], itens: [FISICO, { ...FISICO, id: 'd2', nome: 'Folha' }] });
    clicar('Executar Eliminação');
    fireEvent.click(janela().getByRole('button', { name: 'Descarte de todos os itens em papel' }));
    fireEvent.click(janela().getByRole('option', { name: 'Reciclagem' }));
    fireEvent.change(janela().getByRole('textbox'), { target: { value: '03/2026' } });
    fireEvent.click(janela().getByRole('button', { name: 'Eliminar definitivamente' }));

    await waitFor(() => expect(api.post.mock.calls[0]?.[1]).toMatchObject({
      descartes: [{ id: 'd1', metodo: 'Reciclagem' }, { id: 'd2', metodo: 'Reciclagem' }],
    }));
  });

  it('should keep in the window what the API refused, and say that nothing was eliminated', async () => {
    mockDisponivel = true;
    api.post.mockRejectedValue(new Error('"Folha" mudou depois da aprovação.'));
    await abrir({ ...EM_EDITAL, acoes: ['EXECUTAR'], itens: [DIGITAL] });
    clicar('Executar Eliminação');
    fireEvent.change(janela().getByRole('textbox'), { target: { value: '03/2026' } });
    fireEvent.click(janela().getByRole('button', { name: 'Eliminar definitivamente' }));

    expect(await janela().findByRole('alert')).toHaveTextContent('A Eliminação não foi concluída. "Folha" mudou depois da aprovação.');
  });

  it('should tell until when the Edital holds the execution', async () => {
    await abrir(EM_EDITAL);
    expect(screen.getByText(/A execução é liberada depois de 02\/04\/2026/)).toBeInTheDocument();
  });
});
