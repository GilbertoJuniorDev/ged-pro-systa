import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ABA_AVALIACAO, type AbaAvaliacao, type ItemGestaoDto } from '@ged/types';
import { apiClient } from '@/lib/api-client';
import { abrirTela, item, pagina, pedidos, REGRA } from '../../../../../../test/gestao-documental';
import { AvaliacaoPageClient } from './avaliacao-page-client';

jest.mock('next-auth/react', () => ({
  useSession: () => jest.requireActual<{ SESSAO: unknown }>('../../../../../../test/gestao-documental').SESSAO,
}));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const api = jest.mocked(apiClient);
const PERMANENTE = { ...REGRA, destinacaoPrevista: 'GUARDA_PERMANENTE' } as const;
let filas: Record<AbaAvaliacao, readonly ItemGestaoDto[]>;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-03-10T15:00:00Z'), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'queueMicrotask', 'nextTick', 'performance'] });
  jest.clearAllMocks();
  filas = {
    ELIMINACAO: [item('Fornecedores 2019', { documentos: 48, localizacao: 'CX-0031' }), item('Nota', { tipo: 'DOCUMENTO', numeroProtocolo: '2019/000007' })],
    RECOLHIMENTO: [item('Atas', { regra: PERMANENTE })],
    ENVIADOS: [],
  };
  api.get.mockImplementation((path) => {
    const aba = new URL(path, 'http://ged.local').searchParams.get('aba') as AbaAvaliacao;
    return Promise.resolve(pagina(filas[aba]));
  });
  api.post.mockResolvedValue({});
  api.delete.mockResolvedValue({});
});
afterEach(() => jest.useRealTimers());

const linha = (nome: string) => screen.findByRole('row', { name: new RegExp(nome) });
const selecionar = async (nome: string) => fireEvent.click(within(await linha(nome)).getByRole('checkbox'));
const decidir = () => fireEvent.click(screen.getByRole('button', { name: 'Decidir' }));
const janela = () => within(screen.getByRole('dialog', { name: 'Decidir a destinação' }));
const escolher = (nome: RegExp) => fireEvent.click(janela().getByRole('radio', { name: nome }));
const registrar = () => janela().getByRole('button', { name: 'Registrar decisão' });
const justificar = (texto: string) => fireEvent.change(janela().getByRole('textbox', { name: /^Justificativa/ }), { target: { value: texto } });

describe('Avaliação', () => {
  it('should list the items of the tab in the active departamento, with the rule applied to each one', async () => {
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.ELIMINACAO} />);

    const dossie = await linha('Fornecedores 2019');
    expect(dossie).toHaveTextContent('Dossiê · 48 documentos · CX-0031');
    expect(dossie).toHaveTextContent('020.1 — Contratos');
    expect(dossie).toHaveTextContent('Temporalidade v2 · início 31/12/2020');
    expect(dossie).toHaveTextContent('Destinação prevista: Eliminação');
    expect(dossie).toHaveTextContent('31/12/2025');
    expect(await linha('Nota')).toHaveTextContent('Documento avulso · 2019/000007');
    expect(pedidos(api.get as jest.Mock, '/avaliacao')).toContainEqual({ departamentoId: 'dept-fin', aba: 'ELIMINACAO', page: '1', limit: '20' });
  });

  it('should have the three tabs, each with its address and its total', async () => {
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.RECOLHIMENTO} />);

    expect(await screen.findByRole('tab', { name: 'Para eliminação (2)' })).toHaveAttribute('href', '/documents/avaliacao');
    expect(await screen.findByRole('tab', { name: 'Para recolhimento (1)' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('tab', { name: 'Enviados para avaliação (0)' })).toHaveAttribute('href', '/documents/avaliacao?aba=enviados');
  });

  it('should confirm the foreseen Destinação of the whole batch without a justificativa', async () => {
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.ELIMINACAO} />);
    await selecionar('Fornecedores 2019');
    await selecionar('Nota');
    expect(screen.getByText('Selecionado: 1 dossiê e 1 documento avulso, com 49 documentos')).toBeInTheDocument();
    decidir();
    expect(registrar()).toBeDisabled();
    escolher(/^Eliminar/);
    fireEvent.click(registrar());

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/avaliacao',
        { itens: [{ tipo: 'DOSSIE', id: 'id-Fornecedores 2019' }, { tipo: 'DOCUMENTO', id: 'id-Nota' }], decisao: 'ELIMINAR' },
        { token: 't' },
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Decidir' })).toBeDisabled(); // a seleção acabou
  });

  it('should require a justificativa for a decision other than the foreseen one', async () => {
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.ELIMINACAO} />);
    await selecionar('Nota');
    decidir();
    escolher(/^Guarda permanente/);
    justificar('   ');
    expect(registrar()).toBeDisabled();
    justificar('Valor histórico');
    fireEvent.click(registrar());

    await waitFor(() => expect(api.post.mock.calls[0]?.[1]).toEqual({
      itens: [{ tipo: 'DOCUMENTO', id: 'id-Nota' }], decisao: 'PERMANENTE', justificativa: 'Valor histórico',
    }));
  });

  it('should postpone only with a justificativa and a date after today', async () => {
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.ELIMINACAO} />);
    await selecionar('Nota');
    decidir();
    escolher(/^Prorrogar/);
    justificar('Ação em curso');
    expect(registrar()).toBeDisabled();

    fireEvent.click(janela().getByRole('button', { name: 'Prorrogar até' }));
    fireEvent.click(janela().getAllByRole('button', { name: '10' })[0] as HTMLElement); // hoje; o outro é de abril
    expect(janela().getByText('Escolha uma data depois de hoje.')).toBeInTheDocument();
    expect(registrar()).toBeDisabled();

    fireEvent.click(janela().getByRole('button', { name: 'Prorrogar até' }));
    fireEvent.click(janela().getAllByRole('button', { name: '11' })[0] as HTMLElement);
    fireEvent.click(registrar());
    await waitFor(() => expect(api.post.mock.calls[0]?.[1]).toEqual({
      itens: [{ tipo: 'DOCUMENTO', id: 'id-Nota' }], decisao: 'PRORROGAR', justificativa: 'Ação em curso', prorrogadoAte: '2026-03-11',
    }));
  });

  it('should never offer to eliminate what is foreseen for Guarda permanente', async () => {
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.RECOLHIMENTO} />);
    await selecionar('Atas');
    decidir();

    expect(janela().getByRole('radio', { name: /^Eliminar/ })).toBeDisabled();
    expect(janela().getByText(/prevista para Guarda permanente/)).toBeInTheDocument();
  });

  it('should let a Dossiê with documents out of reach be kept, but not eliminated, without telling how many', async () => {
    filas.ELIMINACAO = [item('Processo', { documentos: 9, impedimento: 'GUARDA_ITENS_SEM_ACESSO' })];
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.ELIMINACAO} />);
    expect(await linha('Processo')).toHaveTextContent('Este Dossiê guarda itens a que você não tem acesso.');
    await selecionar('Processo');
    decidir();

    expect(janela().getByRole('radio', { name: /^Eliminar/ })).toBeDisabled();
    expect(janela().getByRole('radio', { name: /^Guarda permanente/ })).toBeEnabled();
  });

  it.each([
    ['SEM_PERMISSAO', 'Você não tem permissão para agir neste item.'],
    ['EM_LISTAGEM', 'Está em uma Listagem de eliminação em andamento.'],
    ['DENTRO_DE_DOSSIE', 'Está em um Dossiê, que é avaliado inteiro: só pode ser mantido.'],
  ] as const)('should not let an item with %s be chosen, and tell why', async (impedimento, motivo) => {
    filas.ELIMINACAO = [item('Preso', { impedimento })];
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.ELIMINACAO} />);

    const preso = await linha('Preso');
    expect(within(preso).getByRole('checkbox')).toBeDisabled();
    expect(preso).toHaveTextContent(motivo);
    expect(within(preso).queryByRole('button')).not.toBeInTheDocument();
  });

  it('should show the decision already made and let it be changed', async () => {
    filas.ELIMINACAO = [
      item('Folha', { avaliacao: { decisao: 'ELIMINAR', justificativa: 'Conferido', prorrogadoAte: null, decididoPorNome: 'Ana Reis', decididoEm: '2026-03-01T12:00:00Z' } }),
    ];
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.ELIMINACAO} />);

    const folha = await linha('Folha');
    expect(folha).toHaveTextContent('Eliminar');
    expect(folha).toHaveTextContent('Ana Reis, em 01/03/2026');
    expect(folha).toHaveTextContent('Conferido');
    fireEvent.click(within(folha).getByRole('button', { name: 'Trocar decisão: Folha' }));
    expect(janela().getByText('Selecionado: 1 dossiê, com 1 documento')).toBeInTheDocument();
  });

  it('should keep the window and what was typed when the API refuses', async () => {
    api.post.mockRejectedValueOnce(new Error('Item já recolhido'));
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.ELIMINACAO} />);
    await selecionar('Nota');
    decidir();
    escolher(/^Guarda permanente/);
    justificar('Valor histórico');
    fireEvent.click(registrar());

    await waitFor(() => expect(registrar()).toBeEnabled());
    expect(janela().getByRole('textbox')).toHaveValue('Valor histórico');
  });

  it('should tell who has no permission, without asking the API', () => {
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.ELIMINACAO} />, ['VISUALIZAR', 'MONTAR_ELIMINACAO']);

    expect(screen.getByText('Você não tem permissão para avaliar documentos.')).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('should tell when the list fails', async () => {
    api.get.mockRejectedValue(new Error('fora do ar'));
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.ELIMINACAO} />);

    expect(await screen.findByText('Erro ao carregar os itens da Avaliação.')).toBeInTheDocument();
  });
});

describe('Enviados para avaliação', () => {
  const envio = { motivo: 'Validade não renovada', enviadoPorNome: 'Bia', enviadoEm: '2026-03-02T12:00:00Z' };
  beforeEach(() => {
    filas.ENVIADOS = [
      item('Alvará', { tipo: 'DOCUMENTO', id: 'doc-1', envio, impedimento: 'PRAZO_NAO_CUMPRIDO' }),
      item('Certidão', { tipo: 'DOCUMENTO', id: 'doc-2', envio, regra: { ...REGRA, cumpridoEm: '2026-03-10' } }),
    ];
  });

  it('should tell why each one was sent, and let it stay as it is after confirming', async () => {
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.ENVIADOS} />);
    const alvara = await linha('Alvará');
    expect(alvara).toHaveTextContent('Validade não renovada');
    expect(alvara).toHaveTextContent('Bia, em 02/03/2026');

    fireEvent.click(within(alvara).getByRole('button', { name: 'Manter como está: Alvará' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Manter como está' }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/avaliacao/envios/doc-1', { token: 't' }));
  });

  it('should only decide on what the API says can be decided', async () => {
    abrirTela(<AvaliacaoPageClient aba={ABA_AVALIACAO.ENVIADOS} />);

    const alvara = await linha('Alvará');
    expect(within(alvara).getByRole('checkbox')).toBeDisabled();
    expect(alvara).toHaveTextContent(/prazos de guarda ainda não foram cumpridos.*só pode ser mantido/);
    await selecionar('Certidão'); // cumpre hoje
    decidir();
    expect(janela().getByRole('radio', { name: /^Eliminar/ })).toBeEnabled();
  });
});
