import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ItemGestaoDto } from '@ged/types';
import { apiClient } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { abrirTela, item, pagina, pedidos, REGRA } from '../../../../../../test/gestao-documental';
import { RecolhimentoPageClient } from './recolhimento-page-client';

jest.mock('next-auth/react', () => ({
  useSession: () => jest.requireActual<{ SESSAO: unknown }>('../../../../../../test/gestao-documental').SESSAO,
}));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn() },
}));
jest.mock('@/lib/download', () => ({ downloadFile: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const api = jest.mocked(apiClient);
const AVALIADO = {
  regra: { ...REGRA, destinacaoPrevista: 'GUARDA_PERMANENTE' },
  avaliacao: { decisao: 'PERMANENTE', justificativa: null, prorrogadoAte: null, decididoPorNome: 'Ana Reis', decididoEm: '2026-03-01T12:00:00Z' },
} as const;
const TERMO = {
  id: 'ato-9', tipo: 'RECOLHIMENTO', numero: '01/2026', itens: 1, documentos: 12, registradoPorNome: null,
  registradoEm: '2026-03-01T12:00:00Z',
} as const;
let itens: readonly ItemGestaoDto[];

beforeEach(() => {
  jest.clearAllMocks();
  itens = [item('Atas', { ...AVALIADO, documentos: 12 }), item('Preso', { ...AVALIADO, impedimento: 'SEM_PERMISSAO' })];
  api.get.mockImplementation((path) => {
    if (path.startsWith('/atos/itens?')) return Promise.resolve(pagina(itens));
    if (path.startsWith('/atos?')) return Promise.resolve({ data: [TERMO], total: 1, page: 1, limit: 10 });
    return Promise.resolve([]);
  });
  api.post.mockResolvedValue(TERMO);
});

const linha = (nome: string) => screen.findByRole('row', { name: new RegExp(nome) });

it('should list what was evaluated for Guarda permanente in the active departamento, with who decided', async () => {
  abrirTela(<RecolhimentoPageClient />);

  expect(await linha('Atas')).toHaveTextContent('Ana Reis, em 01/03/2026');
  expect(pedidos(api.get as jest.Mock, '/atos/itens')).toEqual([
    { tipo: 'RECOLHIMENTO', departamentoId: 'dept-fin', page: '1', limit: '20' },
  ]);
  const preso = await linha('Preso');
  expect(within(preso).getByRole('checkbox')).toBeDisabled();
  expect(preso).toHaveTextContent('Você não tem permissão para agir neste item.');
});

it('should collect the batch after telling that it can never be eliminated, and offer the termo', async () => {
  abrirTela(<RecolhimentoPageClient />);
  fireEvent.click(within(await linha('Atas')).getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Recolher e gerar termo' }));
  const janela = within(screen.getByRole('dialog', { name: 'Recolher e gerar o termo?' }));
  expect(janela.getByText(/nunca mais pode ser eliminado/)).toBeInTheDocument();
  expect(janela.queryByRole('textbox')).not.toBeInTheDocument();
  fireEvent.click(janela.getByRole('button', { name: 'Recolher' }));

  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith(
      '/atos',
      { tipo: 'RECOLHIMENTO', departamentoId: 'dept-fin', itens: [{ tipo: 'DOSSIE', id: 'id-Atas' }] },
      { token: 't' },
    ),
  );
  const aviso = await screen.findByText('Termo de Recolhimento 01/2026 registrado, com 1 item.');
  fireEvent.click(within(aviso.closest('div') as HTMLElement).getByRole('button', { name: 'Baixar termo (PDF)' }));
  await waitFor(() => expect(downloadFile).toHaveBeenCalledWith('/atos/ato-9/pdf', 't', 'termo-de-recolhimento-01-2026.pdf'));
});

it('should list the termos already issued', async () => {
  abrirTela(<RecolhimentoPageClient />);

  const termos = await screen.findByRole('table', { name: 'Termos de Recolhimento emitidos' });
  expect(await within(termos).findByRole('row', { name: /01\/2026/ })).toHaveTextContent('Usuário removido');
});

it('should tell who has no permission, without asking the API', () => {
  abrirTela(<RecolhimentoPageClient />, ['VISUALIZAR']);

  expect(screen.getByText('Você não tem permissão para recolher documentos.')).toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalled();
});
