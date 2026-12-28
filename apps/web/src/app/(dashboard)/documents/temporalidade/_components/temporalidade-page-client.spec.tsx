import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import type { ClasseDto, TemporalidadeDto } from '@/types';
import { TemporalidadePageClient } from './temporalidade-page-client';

const replace = jest.fn();
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
jest.mock('@/lib/api-client', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));

const api = jest.mocked(apiClient);
const DATAS = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };

function classe(overrides: Partial<ClasseDto>): ClasseDto {
  return { id: 'id', codigo: '000', nome: 'Classe', descricao: null, isActive: true, classeMaeId: null, departamentoIds: [], folha: true, ...DATAS, ...overrides };
}

function versao(overrides: Partial<TemporalidadeDto>): TemporalidadeDto {
  return {
    id: `${overrides.classeId}-${overrides.versao}`,
    classeId: 'normas',
    versao: 1,
    prazoCorrente: 2,
    prazoIntermediario: 5,
    unidade: 'ANOS',
    eventoInicio: 'ENCERRAMENTO_DOSSIE',
    destinacao: 'ELIMINACAO',
    baseLegal: 'Lei 8.159/91',
    observacao: null,
    vigenteDesde: '2026-02-01',
    criadoPor: null,
    // 22:30 de 31/01 em São Paulo: em UTC já é fevereiro.
    createdAt: '2026-02-01T01:30:00Z',
    ...overrides,
  };
}

const CLASSES = [
  classe({ id: 'pessoal', codigo: '020', nome: 'Pessoal', isActive: false }),
  classe({ id: 'adm', codigo: '010', nome: 'Administração', folha: false }),
  classe({ id: 'normas', codigo: '010.1', nome: 'Normas', classeMaeId: 'adm' }),
];
const VIGENTE = versao({ versao: 2, prazoCorrente: 24, unidade: 'MESES', vigenteDesde: '2026-06-01' });
const HISTORICO = [
  { ...VIGENTE, publicadaPor: 'Ana Souza' },
  { ...versao({ versao: 1, observacao: 'Regra antiga' }), publicadaPor: null },
];

let classes: ClasseDto[];

function entrar(user: Record<string, unknown> = {}): void {
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: { user: { role: 'VIEWER', permissoesDaEmpresa: ['GERENCIAR_CLASSIFICACAO'], modoUso: 'GED', accessToken: 'token', ...user } },
  });
}

async function abrir(classeInicial?: string): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TemporalidadePageClient classeInicial={classeInicial} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(client.isFetching()).toBe(0));
}

const linhas = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);
const linha = (codigo: string) => within(screen.getByRole('row', { name: new RegExp(`${codigo.replace('.', '\\.')} —`) }));
const menu = (codigo: string, acao: string) => {
  fireEvent.click(linha(codigo).getByRole('button', { name: /^Ações de/ }));
  fireEvent.click(screen.getByRole('menuitem', { name: acao }));
};

beforeEach(() => {
  jest.resetAllMocks();
  Element.prototype.scrollIntoView = jest.fn();
  classes = CLASSES;
  entrar();
  api.get.mockImplementation(async (caminho: string) => {
    if (caminho === '/classes') return classes;
    if (caminho === '/classes/temporalidades-vigentes') return [VIGENTE];
    if (caminho === '/classes/normas/temporalidades') return HISTORICO;
    return [];
  });
});

it('should show the prazos, Destinação, base legal and current version of each Classe, in the order of the plan', async () => {
  await abrir();

  expect(linhas().map((l) => l.textContent?.match(/\d{3}(\.\d)?/)?.[0])).toEqual(['010', '010.1', '020']);
  for (const texto of ['24 meses', 'a partir do encerramento do Dossiê', '5 meses', 'Eliminação', 'Lei 8.159/91', 'v2', 'desde 01/06/2026']) {
    expect(linha('010.1').getByText(texto)).toBeInTheDocument();
  }
});

it('should say that the prazos of a Classe with children are in the children, and offer nothing to edit', async () => {
  await abrir();

  expect(linha('010').getByText('Tem Classes filhas: os prazos ficam nas filhas.')).toBeInTheDocument();
  expect(linha('010').queryByRole('button', { name: /^Ações de|prazos/ })).not.toBeInTheDocument();
});

it('should say in text when a Classe is inactive or has no prazos', async () => {
  await abrir();

  expect(linha('020').getByText('Inativa')).toBeInTheDocument();
  expect(linha('020').getByText('Sem Temporalidade')).toBeInTheDocument();
});

it('should find a Classe by code or name', async () => {
  await abrir();
  fireEvent.change(screen.getByRole('textbox', { name: 'Buscar por código ou nome' }), { target: { value: 'nórmas' } });

  expect(linhas()).toHaveLength(1);
  expect(linha('010.1').getByText('v2')).toBeInTheDocument();
});

it('should page a large plan', async () => {
  classes = Array.from({ length: 120 }, (_, i) => classe({ id: `c${i}`, codigo: String(100 + i), nome: `Classe ${i}` }));
  await abrir();

  expect(linhas()).toHaveLength(50);
  expect(screen.getByText(/120 Classes · Página 1 de 3/)).toBeInTheDocument();
});

it('should show every version, read only, with who published it and when', async () => {
  await abrir();
  fireEvent.click(linha('010.1').getByRole('button', { name: '010.1 — Normas' }));
  const janela = within(await screen.findByRole('dialog', { name: '010.1 — Normas' }));

  expect((await janela.findAllByRole('listitem')).map((v) => v.textContent)).toEqual([
    expect.stringMatching(/Versão 2.*Vigente.*24 meses.*01\/06\/2026.*31\/01\/2026 por Ana Souza/),
    expect.stringMatching(/Versão 1.*2 anos.*Regra antiga/),
  ]);
  expect(janela.queryByRole('textbox')).not.toBeInTheDocument();
});

it('should open the Classe of the address and clean the address when closed', async () => {
  await abrir('normas');
  const janela = within(await screen.findByRole('dialog', { name: '010.1 — Normas' }));
  fireEvent.click(janela.getByRole('button', { name: 'Fechar' }));

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(replace).toHaveBeenCalledWith('/documents/temporalidade', { scroll: false });
});

it('should explain when the Classe of the address cannot be found', async () => {
  await abrir('outra');

  expect(screen.getByRole('alert')).toHaveTextContent('A Classe pedida não existe ou está fora do seu acesso.');
});

it('should start a new version from the current one and send it as a new version', async () => {
  api.post.mockResolvedValue({});
  await abrir();
  menu('010.1', 'Editar prazos');
  const janela = within(screen.getByRole('dialog', { name: 'Nova versão da Temporalidade' }));

  expect(janela.getByLabelText(/^Prazo corrente/)).toHaveValue(24);
  expect(janela.getByLabelText(/^Base legal/)).toHaveValue('Lei 8.159/91');
  expect(janela.getByRole('button', { name: 'Publicar versão' })).toBeDisabled();

  fireEvent.change(janela.getByLabelText(/^Prazo corrente/), { target: { value: '36' } });
  fireEvent.click(janela.getByRole('button', { name: 'Publicar versão' }));
  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith(
      '/classes/normas/temporalidades',
      expect.objectContaining({ prazoCorrente: 36, prazoIntermediario: 5, unidade: 'MESES', baseLegal: 'Lei 8.159/91' }),
      expect.anything(),
    ),
  );
});

it('should require the base legal for Eliminação, and never take an empty prazo as zero', async () => {
  await abrir();
  menu('010.1', 'Editar prazos');
  const janela = within(screen.getByRole('dialog', { name: 'Nova versão da Temporalidade' }));
  fireEvent.change(janela.getByLabelText(/^Base legal/), { target: { value: ' ' } });
  fireEvent.change(janela.getByLabelText(/^Prazo intermediário/), { target: { value: '' } });
  fireEvent.click(janela.getByRole('button', { name: 'Publicar versão' }));

  expect(await janela.findByText('Informe um número')).toBeInTheDocument();
  fireEvent.change(janela.getByLabelText(/^Prazo intermediário/), { target: { value: '3' } });
  expect(await janela.findByText('A base legal é obrigatória na Eliminação')).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});

it('should let someone without the permission read everything and change nothing', async () => {
  entrar({ permissoesDaEmpresa: [] });
  await abrir();

  expect(screen.queryByRole('button', { name: /prazos/i })).not.toBeInTheDocument();
  fireEvent.click(linha('010.1').getByRole('button', { name: '010.1 — Normas' }));
  const janela = within(await screen.findByRole('dialog'));
  expect(await janela.findByText('Versão 1')).toBeInTheDocument();
  expect(janela.queryByRole('button', { name: /prazos/i })).not.toBeInTheDocument();
});
