import { ACOES_NO_ARQUIVO } from '@ged/types';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ArquivoDto, EnderecamentoDto, NivelEnderecamento } from '@/types';
import { EnderecamentoPageClient } from './enderecamento-page-client';

const mockUseEnderecamentos = jest.fn();
const mockUseArquivosNoLocal = jest.fn();
const mutation = { mutate: jest.fn(), isPending: false };

jest.mock('@/hooks/use-enderecamento', () => ({
  useEnderecamentos: () => mockUseEnderecamentos(),
  useCreateEnderecamento: () => mutation,
  useUpdateEnderecamento: () => mutation,
  useDeleteEnderecamento: () => mutation,
}));

jest.mock('@/hooks/use-arquivos', () => ({
  useArquivosNoLocal: (id: string | null) => mockUseArquivosNoLocal(id),
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

function local(id: string, nivel: NivelEnderecamento, nome: string, paiId: string | null = null): EnderecamentoDto {
  return { id, nivel, nome, paiId, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
}

function arquivo(id: string, codigo: string, nome: string, enderecamentoId: string): ArquivoDto {
  return {
    id,
    codigo,
    ano: 2026,
    sequencia: 1,
    nome,
    descricao: null,
    status: 'ABERTO',
    nivelAcesso: 'RESTRITO',
    dataEncerramento: null,
    encerradoPorId: null,
    enderecamentoId,
    suporte: 'FISICO',
    responsavel: null,
    dataAbertura: '2026-01-01',
    departamentoId: 'dept',
    departamentoNome: 'Financeiro',
    temDossies: false,
    acoes: ACOES_NO_ARQUIVO,
    departamentosAdicionais: [],
    dossiesCount: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

const LOCAIS = [
  local('sede', 'PREDIO', 'Sede'),
  local('sala', 'SALA', 'Sala 2', 'sede'),
  local('caixa', 'CAIXA', 'Caixa 7', 'sala'),
];

describe('EnderecamentoPageClient', () => {
  beforeEach(() => {
    mockUseEnderecamentos.mockReturnValue({ data: LOCAIS, isLoading: false, isError: false });
    mockUseArquivosNoLocal.mockReturnValue({ data: undefined, isLoading: false });
  });

  it('mostra os locais cadastrados em árvore, com o nível de cada um', () => {
    render(<EnderecamentoPageClient />);

    const arvore = screen.getByRole('list', { name: 'Endereçamento' });
    expect(within(arvore).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'SedePrédio',
      'Sala 2Sala',
      'Caixa 7Caixa',
    ]);
  });

  it('ao selecionar um local, mostra o caminho e os Arquivos guardados nele e nos sublocais', () => {
    mockUseArquivosNoLocal.mockImplementation((id: string | null) => ({
      data:
        id === 'sala'
          ? { data: [arquivo('a1', 'FIN-2026-001', 'Contratos', 'caixa')], total: 1, page: 1, limit: 100 }
          : undefined,
      isLoading: false,
    }));
    render(<EnderecamentoPageClient />);

    fireEvent.click(screen.getByRole('button', { name: /Sala 2/ }));

    expect(screen.getByRole('heading', { name: 'Sede / Sala 2' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /FIN-2026-001/ });
    expect(link).toHaveAttribute('href', '/documents?arquivo=a1');
    expect(screen.getByText('Sede / Sala 2 / Caixa 7')).toBeInTheDocument();
  });

  it('avisa quando nada está guardado no local', () => {
    mockUseArquivosNoLocal.mockReturnValue({
      data: { data: [], total: 0, page: 1, limit: 100 },
      isLoading: false,
    });
    render(<EnderecamentoPageClient />);

    fireEvent.click(screen.getByRole('button', { name: /Caixa 7/ }));

    expect(screen.getByText('Nenhum Arquivo guardado neste local.')).toBeInTheDocument();
  });

  it('mostra estado vazio sem locais cadastrados', () => {
    mockUseEnderecamentos.mockReturnValue({ data: [], isLoading: false, isError: false });
    render(<EnderecamentoPageClient />);

    expect(screen.getByText('Nenhum local cadastrado.')).toBeInTheDocument();
  });
});
