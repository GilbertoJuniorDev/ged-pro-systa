import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import type { ItemGestaoDto, PermissaoDoDepartamento } from '@ged/types';
import { apiClient } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { abrirTela, item, pedidos, REGRA } from '../../../test/gestao-documental';
import { TransferenciaList } from './transferencia-list';

const replaceState = jest.spyOn(window.history, 'replaceState').mockImplementation(() => undefined);
jest.mock('next-auth/react', () => ({
  useSession: () => jest.requireActual<{ SESSAO: unknown }>('../../../test/gestao-documental').SESSAO,
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn() }),
  usePathname: () => '/documents/transferencias',
  useSearchParams: jest.fn(),
}));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn() },
}));
jest.mock('@/lib/download', () => ({ downloadFile: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const get = jest.mocked(apiClient.get);
const post = jest.mocked(apiClient.post);
const CLASSE = { id: 'b7f1a1de-0000-4000-8000-000000000002', codigo: '010', nome: 'Pessoal' };
const CORRENTE = { ...REGRA, inicioContagem: '2024-01-01' };
const apto = (nome: string, outros: Partial<ItemGestaoDto> = {}) =>
  item(nome, { regra: { ...CORRENTE, cumpridoEm: '2025-06-01' }, ...outros });
const aguardando = (nome: string, outros: Partial<ItemGestaoDto> = {}) =>
  item(nome, { regra: { ...CORRENTE, cumpridoEm: '2999-06-01' }, ...outros });
const semRegra = { regra: null, documentos: 1 } as const;
const GUIA = {
  id: 'ato-1', tipo: 'TRANSFERENCIA', numero: '03/2026', itens: 2, documentos: 49, registradoPorNome: 'Ana Reis',
  registradoEm: '2026-03-01T12:00:00Z',
} as const;

let itens: ItemGestaoDto[];

function abrir(search = '', permissoes?: readonly PermissaoDoDepartamento[]) {
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams(search));
  abrirTela(<TransferenciaList />, permissoes);
}

const linha = (nome: string) => screen.findByRole('row', { name: new RegExp(nome) });
const selecionar = async (nome: string) => fireEvent.click(within(await linha(nome)).getByRole('checkbox'));
const indicador = (nome: string) =>
  within(screen.getByRole('region', { name: 'Indicadores de transferência' })).getByRole('link', { name: new RegExp(nome) });
const abrirJanela = () => fireEvent.click(screen.getByRole('button', { name: 'Transferir e gerar guia' }));
const janela = () => within(screen.getByRole('dialog', { name: 'Transferir e gerar a guia?' }));
const confirmar = () => janela().getByRole('button', { name: 'Transferir' });

beforeEach(() => {
  jest.clearAllMocks();
  itens = [apto('Fornecedores 2024', { documentos: 48 }), aguardando('Folha 2026')];
  // 24 documentos aptos ao todo; 60 em Fase Corrente.
  get.mockImplementation((path) => {
    const { pathname, searchParams } = new URL(path, 'http://ged.local');
    if (pathname === '/classes') return Promise.resolve([{ ...CLASSE, folha: true, isActive: true, departamentoIds: [] }]);
    if (pathname === '/documents') {
      return Promise.resolve({ data: [], total: searchParams.get('aptoTransferencia') === 'true' ? 24 : 60, page: 1, limit: 1 });
    }
    if (pathname === '/atos') return Promise.resolve({ data: [GUIA], total: 1, page: 1, limit: 10 });
    if (pathname === '/atos/itens') {
      const soAptos = searchParams.get('aptos') === 'true';
      return Promise.resolve({ data: soAptos ? itens.slice(0, 1) : itens, total: soAptos ? 21 : 45, page: 1, limit: 20 });
    }
    if (pathname === '/enderecamentos') return Promise.resolve([{ id: 'l1', nome: 'Prédio A', nivel: 'PREDIO', paiId: null }]);
    return Promise.resolve([]);
  });
  post.mockResolvedValue(GUIA);
});

describe('TransferenciaList', () => {
  it('aberta pelo atalho do Dashboard, lista só os itens aptos, com os totais de documentos', async () => {
    abrir('aptos=1');

    expect(await screen.findByText('21 itens · Página 1 de 2')).toBeInTheDocument();
    expect(screen.queryByText('Folha 2026')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Mostrar apenas aptos' })).toBeChecked();
    await waitFor(() => expect(indicador('Aptos')).toHaveTextContent('24'));
    expect(indicador('Aptos')).toHaveAttribute('aria-current', 'true');
    expect(indicador('Em Fase Corrente')).toHaveTextContent('60');
  });

  it('sem o filtro, os totais são de tudo, e não da página', async () => {
    abrir();

    expect(await screen.findByText('45 itens · Página 1 de 3')).toBeInTheDocument();
    await waitFor(() => expect(indicador('Aptos')).toHaveTextContent('24'));
    expect(indicador('Em Fase Corrente')).toHaveTextContent('60');
    expect(indicador('Aptos')).toHaveAttribute('href', '/documents/transferencias?aptos=1');
  });

  it('guarda os filtros no endereço, e trocar um deles volta à primeira página', async () => {
    abrir('page=2');
    await linha('Folha 2026');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar apenas aptos' }));
    expect(replaceState).toHaveBeenLastCalledWith(null, '', '/documents/transferencias?aptos=1');
    fireEvent.click(screen.getByRole('button', { name: 'Classe' }));
    fireEvent.click(await screen.findByRole('option', { name: '010 — Pessoal' }));
    expect(replaceState).toHaveBeenLastCalledWith(null, '', `/documents/transferencias?classe=${CLASSE.id}`);
  });

  it('a Classe do endereço vale para a lista e para os totais', async () => {
    abrir(`classe=${CLASSE.id}&aptos=1&page=2`);
    await linha('Fornecedores 2024');

    expect(pedidos(get as jest.Mock, '/atos/itens')).toEqual([
      { tipo: 'TRANSFERENCIA', departamentoId: 'dept-fin', classeId: CLASSE.id, aptos: 'true', page: '2', limit: '20' },
    ]);
    const totais = pedidos(get as jest.Mock, '/documents');
    expect(totais).toHaveLength(2);
    for (const filtros of totais) {
      expect(filtros).toMatchObject({ fase: 'CORRENTE', departamentoId: 'dept-fin', soDoDono: 'true', classeId: CLASSE.id });
    }
  });

  it('diz o que é cada item, a Classe, as datas no dia certo e a Situação', async () => {
    abrir();

    const dossie = await linha('Fornecedores 2024');
    expect(dossie).toHaveTextContent('Dossiê · 48 documentos');
    expect(dossie).toHaveTextContent('020.1 — Contratos');
    expect(dossie).toHaveTextContent('01/01/2024');
    expect(dossie).toHaveTextContent('01/06/2025');
    expect(dossie).toHaveTextContent('Apto');
    expect(await linha('Folha 2026')).toHaveTextContent('Aguardando prazo');
  });

  it('sem Classe: aparece, diz o que falta, não é selecionável e pode ser classificado', async () => {
    itens = [
      item('Avulso solto', { ...semRegra, tipo: 'DOCUMENTO', pendencia: 'SEM_CLASSE' }),
      item('Processo 9', { ...semRegra, id: 'p1', pendencia: 'SEM_CLASSE' }),
    ];
    post.mockResolvedValue({ dossiesClassificados: 1, documentosClassificados: 0, itensNaoClassificados: [] });
    abrir();

    const solto = await linha('Avulso solto');
    expect(solto).toHaveTextContent('Classifique para transferir');
    expect(within(solto).getByRole('checkbox')).toBeDisabled();
    expect(within(solto).queryByRole('button', { name: /Transferir/ })).not.toBeInTheDocument();
    expect(within(solto).getByRole('button', { name: 'Classificar: Avulso solto' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Classificar dossiê: Processo 9' }));
    const classificar = screen.getByRole('dialog', { name: 'Classificar dossiê' });
    fireEvent.click(within(classificar).getByRole('button', { name: 'Classe' }));
    fireEvent.click(within(classificar).getByRole('option', { name: '010 — Pessoal' }));
    fireEvent.click(within(classificar).getByRole('button', { name: 'Classificar' }));
    await waitFor(() =>
      expect(post.mock.calls[0]?.[1]).toEqual({ classeId: CLASSE.id, dossieIds: ['p1'], documentIds: [] }),
    );
  });

  it('Classe sem Temporalidade: não transfere, e diz por quê', async () => {
    itens = [item('Sem prazo', { ...semRegra, pendencia: 'SEM_TEMPORALIDADE' })];
    abrir();

    const semPrazo = await linha('Sem prazo');
    expect(semPrazo).toHaveTextContent('A Classe não tem Temporalidade');
    expect(within(semPrazo).getByRole('checkbox')).toBeDisabled();
    expect(within(semPrazo).queryByRole('button')).not.toBeInTheDocument();
  });

  it('o que a pessoa vê e não pode transferir nem classificar aparece sem ação, e diz por quê', async () => {
    itens = [
      apto('Alheio', { impedimento: 'SEM_PERMISSAO' }),
      item('Solto', { ...semRegra, tipo: 'DOCUMENTO', pendencia: 'SEM_CLASSE' }),
      apto('Livre'),
    ];
    abrir('', ['VISUALIZAR', 'TRANSFERIR_RECOLHER']);

    const alheio = await linha('Alheio');
    expect(within(alheio).queryByRole('button')).not.toBeInTheDocument();
    expect(alheio).toHaveTextContent('Você não tem permissão para agir neste item.');
    const solto = await linha('Solto');
    expect(within(solto).queryByRole('button')).not.toBeInTheDocument();
    expect(solto).toHaveTextContent('Você não pode classificar este item.');
    expect(within(await linha('Livre')).getByRole('button', { name: 'Transferir: Livre' })).toBeEnabled();
  });

  it('diz o erro no lugar da lista', async () => {
    get.mockRejectedValue(new Error('fora do ar'));
    abrir();

    expect(await screen.findByText('Erro ao carregar os itens.')).toBeInTheDocument();
  });
});

describe('Transferir em lote', () => {
  it('aptos: transfere sem justificativa, limpa a seleção e oferece a guia', async () => {
    itens = [apto('Fornecedores 2024', { documentos: 48 }), apto('Nota', { tipo: 'DOCUMENTO' })];
    abrir();
    await selecionar('Fornecedores 2024');
    await selecionar('Nota');
    abrirJanela();
    expect(janela().queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.click(confirmar());

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/atos',
        {
          tipo: 'TRANSFERENCIA',
          departamentoId: 'dept-fin',
          itens: [{ tipo: 'DOSSIE', id: 'id-Fornecedores 2024' }, { tipo: 'DOCUMENTO', id: 'id-Nota' }],
        },
        { token: 't' },
      ),
    );
    const aviso = await screen.findByText(/Guia de Transferência 03\/2026 registrada/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Transferir e gerar guia' })).toBeDisabled();
    fireEvent.click(within(aviso.closest('div') as HTMLElement).getByRole('button', { name: 'Baixar guia (PDF)' }));
    await waitFor(() => expect(downloadFile).toHaveBeenCalledWith('/atos/ato-1/pdf', 't', 'guia-de-transferencia-03-2026.pdf'));
  });

  it('antes do prazo, exige a justificativa, e diz quantos são', async () => {
    abrir();
    await selecionar('Fornecedores 2024');
    await selecionar('Folha 2026');
    abrirJanela();
    expect(janela().getByText(/^1 de 2 itens ainda não cumpriu o prazo da Fase Corrente/)).toBeInTheDocument();
    expect(confirmar()).toBeDisabled();
    fireEvent.change(janela().getByRole('textbox', { name: 'Justificativa' }), { target: { value: ' Mudança de sala ' } });
    fireEvent.click(confirmar());

    await waitFor(() => expect(post.mock.calls[0]?.[1]).toMatchObject({ justificativa: 'Mudança de sala' }));
  });

  it('a contagem que ainda não começou também é antes do prazo', async () => {
    itens = [item('Aberto', { ...semRegra, pendencia: 'CONTAGEM_NAO_INICIADA' })];
    abrir();
    expect(await linha('Aberto')).toHaveTextContent('A contagem do prazo ainda não começou.');
    await selecionar('Aberto');
    abrirJanela();
    expect(confirmar()).toBeDisabled();
  });

  it('manda o novo local, quando a pessoa escolhe um', async () => {
    abrir();
    fireEvent.click(within(await linha('Fornecedores 2024')).getByRole('button', { name: 'Transferir: Fornecedores 2024' }));
    fireEvent.click(janela().getByRole('button', { name: 'Novo local (opcional)' }));
    fireEvent.click(await janela().findByRole('option', { name: /Prédio A/ }));
    fireEvent.click(confirmar());

    await waitFor(() => expect(post.mock.calls[0]?.[1]).toMatchObject({ novaLocalizacao: 'Prédio A' }));
  });

  it('recusado, mantém a janela aberta e diz o motivo da API', async () => {
    post.mockRejectedValue(new Error('"Folha 2026" mudou: nada foi transferido'));
    abrir();
    await selecionar('Fornecedores 2024');
    abrirJanela();
    fireEvent.click(confirmar());

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('"Folha 2026" mudou: nada foi transferido'));
    await waitFor(() => expect(confirmar()).toBeEnabled());
  });

  it('lista as guias já emitidas, e baixa cada uma', async () => {
    abrir();

    const guias = await screen.findByRole('table', { name: 'Guias de Transferência emitidas' });
    const guia = await within(guias).findByRole('row', { name: /03\/2026/ });
    expect(guia).toHaveTextContent('2 itens');
    expect(guia).toHaveTextContent('49 documentos');
    expect(guia).toHaveTextContent('Ana Reis');
    expect(guia).toHaveTextContent('01/03/2026');
    expect(pedidos(get as jest.Mock, '/atos')).toEqual([{ tipo: 'TRANSFERENCIA', departamentoId: 'dept-fin', page: '1', limit: '10' }]);
    fireEvent.click(within(guia).getByRole('button', { name: /^Baixar guia/ }));
    await waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(1));
  });
});
