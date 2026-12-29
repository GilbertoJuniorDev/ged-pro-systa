import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { ApiError, apiClient } from '@/lib/api-client';
import type { ClasseDto } from '@/types';
import { PlanoClassificacaoPageClient } from './plano-classificacao-page-client';
import { comPerfil, perfilCom } from '../../../../test/perfil';

const push = jest.fn();
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

const api = jest.mocked(apiClient);
const RH = { id: 'dep-rh', nome: 'Recursos Humanos' };

function classe(overrides: Partial<ClasseDto>): ClasseDto {
  return {
    id: 'id',
    codigo: '000',
    nome: 'Classe',
    descricao: null,
    isActive: true,
    classeMaeId: null,
    departamentoIds: [],
    folha: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

// Fora da ordem de propósito: a filha de 010 chega depois de 020.
const PLANO: ClasseDto[] = [
  classe({ id: 'adm', codigo: '010', nome: 'Administração geral', folha: false }),
  classe({ id: 'pessoal', codigo: '020', nome: 'Pessoal', departamentoIds: [RH.id] }),
  classe({ id: 'normas', codigo: '010.1', nome: 'Normas', classeMaeId: 'adm', folha: false }),
  classe({ id: 'portarias', codigo: '010.1.1', nome: 'Portarias', classeMaeId: 'normas' }),
  classe({ id: 'antiga', codigo: '010.2', nome: 'Vale-refeição', classeMaeId: 'adm', isActive: false }),
];

let plano: ClasseDto[];
let larga: boolean;
const ouvintes = new Set<() => void>();

function redimensionar(paraLarga: boolean): void {
  larga = paraLarga;
  act(() => ouvintes.forEach((avisar) => avisar()));
}

function entrar(user: Record<string, unknown> = {}): void {
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: { user: { role: 'ADMIN', permissoesDaEmpresa: ['GERENCIAR_CLASSIFICACAO'], modoUso: 'GED', accessToken: 'token', ...user } },
    update: jest.fn(),
  });
}

async function abrir(): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PlanoClassificacaoPageClient />
    </QueryClientProvider>,
    comPerfil(perfilCom([RH])),
  );
  await screen.findByRole('tree');
}

const itens = () => screen.queryAllByRole('treeitem').map((item) => item.getAttribute('data-codigo'));
const item = (nome: RegExp) => screen.getByRole('treeitem', { name: nome });
const tecla = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key });
const focado = () => document.activeElement?.getAttribute('data-codigo');
const painel = () => within(screen.getByRole('region', { name: /^(010|020)/ }));
const clicar = (nome: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nome }));

beforeEach(() => {
  jest.resetAllMocks();
  Element.prototype.scrollIntoView = jest.fn();
  larga = true;
  ouvintes.clear();
  window.matchMedia = jest.fn().mockImplementation(() => ({
    get matches() {
      return larga;
    },
    addEventListener: (_: string, avisar: () => void) => ouvintes.add(avisar),
    removeEventListener: (_: string, avisar: () => void) => ouvintes.delete(avisar),
  }));
  plano = PLANO;
  api.get.mockImplementation(async (caminho: string) => (caminho === '/classes' ? plano : [RH]));
  entrar();
});

describe('árvore', () => {
  it('should start with the first level expanded and say level and position', async () => {
    await abrir();

    expect(itens()).toEqual(['010', '010.1', '010.2', '020']);
    expect(item(/^010 —/)).toHaveAttribute('aria-expanded', 'true');
    expect(item(/^010\.1 —/)).toHaveAttribute('aria-expanded', 'false');
    expect(item(/^020 —/)).not.toHaveAttribute('aria-expanded');
    expect(item(/^010\.2 —/)).toHaveAttribute('aria-level', '2');
    expect(item(/^010\.2 —/)).toHaveAttribute('aria-posinset', '2');
    expect(item(/^010\.2 —/)).toHaveAttribute('aria-setsize', '2');
  });

  it('should expand and collapse with the mouse without selecting', async () => {
    await abrir();

    clicar('Expandir 010.1 — Normas');
    expect(focado()).toBe('010.1'); // as setas continuam dali
    expect(itens()).toEqual(['010', '010.1', '010.1.1', '010.2', '020']);
    clicar('Recolher 010 — Administração geral');
    expect(itens()).toEqual(['010', '020']);
    expect(screen.queryByRole('treeitem', { selected: true })).not.toBeInTheDocument();

    clicar('Expandir tudo');
    expect(itens()).toHaveLength(5);
    clicar('Recolher tudo');
    expect(itens()).toEqual(['010', '020']);
  });

  it('should be fully usable with the keyboard', async () => {
    await abrir();
    const paradas = screen.getAllByRole('treeitem').filter((el) => el.tabIndex === 0);
    expect(paradas).toHaveLength(1);
    act(() => paradas[0]?.focus());

    tecla('ArrowDown');
    expect(focado()).toBe('010.1');
    tecla('ArrowRight');
    expect(itens()).toContain('010.1.1');
    expect(focado()).toBe('010.1');
    tecla('ArrowRight');
    expect(focado()).toBe('010.1.1');
    tecla('ArrowLeft');
    expect(focado()).toBe('010.1');
    tecla('ArrowLeft');
    expect(itens()).not.toContain('010.1.1');
    tecla('End');
    expect(focado()).toBe('020');
    tecla('Home');
    expect(focado()).toBe('010');
    tecla('v');
    expect(focado()).toBe('010.2');
    tecla('Enter');
    expect(item(/^010\.2 —/)).toHaveAttribute('aria-selected', 'true');
    expect(focado()).toBe('010.2');
    expect(painel().getByLabelText(/^Nome/)).toHaveValue('Vale-refeição');
  });

  it('should keep one keyboard stop when the focused Classe is collapsed away', async () => {
    await abrir();
    act(() => item(/^010\.2 —/).focus());
    clicar('Recolher tudo');

    expect(screen.getAllByRole('treeitem').filter((el) => el.tabIndex === 0)).toHaveLength(1);
  });

  it('should show the levels above a search result, and restore the tree afterwards', async () => {
    await abrir();
    const busca = screen.getByRole('textbox', { name: 'Buscar por código ou nome' });

    fireEvent.change(busca, { target: { value: 'PORTARÍAS' } });
    expect(itens()).toEqual(['010', '010.1', '010.1.1']);
    expect(screen.getByRole('status')).toHaveTextContent('1 Classe encontrada');

    fireEvent.change(busca, { target: { value: 'zzz' } });
    expect(screen.queryByRole('tree')).not.toBeInTheDocument();
    expect(screen.getByText('Nenhuma Classe encontrada.')).toBeInTheDocument();

    fireEvent.change(busca, { target: { value: '' } });
    expect(itens()).toEqual(['010', '010.1', '010.2', '020']);
  });

  it('should say in text that a Classe is inactive or restricted', async () => {
    await abrir();

    expect(item(/^010\.2 — Vale-refeição Inativa$/)).toHaveTextContent('Inativa');
    expect(item(/^020 — Pessoal Restrita$/)).toHaveTextContent('Restrita');
  });
});

describe('painel de edição', () => {
  it('should save the changes and stay open, without any prazo in the form', async () => {
    api.patch.mockResolvedValue({});
    await abrir();
    fireEvent.click(item(/^010\.2 —/));

    expect(painel().queryByText(/Prazo (corrente|intermediário)/)).not.toBeInTheDocument();
    expect(painel().getByRole('link', { name: /Tabela de Temporalidade/ })).toHaveAttribute(
      'href',
      '/documents/temporalidade?classe=antiga',
    );
    fireEvent.change(painel().getByLabelText(/^Nome/), { target: { value: 'Vale-alimentação' } });
    clicar('Salvar');

    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith(
        '/classes/antiga',
        { codigo: '010.2', nome: 'Vale-alimentação', descricao: null, classeMaeId: 'adm', departamentoIds: [] },
        expect.anything(),
      ),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toHaveAttribute('aria-disabled', 'true'));
    expect(painel().getByLabelText(/^Nome/)).toHaveValue('Vale-alimentação');
  });

  it('should keep what was typed when saving fails', async () => {
    api.patch.mockRejectedValue(new Error('Falha simulada'));
    await abrir();
    fireEvent.click(item(/^010\.2 —/));
    fireEvent.change(painel().getByLabelText(/^Nome/), { target: { value: 'Outro nome' } });
    clicar('Salvar');

    await waitFor(() => expect(api.patch).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toHaveAttribute('aria-disabled', 'false'));
    expect(painel().getByLabelText(/^Nome/)).toHaveValue('Outro nome');
  });

  it('should ask before another Classe replaces unsaved changes', async () => {
    await abrir();
    fireEvent.click(item(/^010\.2 —/));
    fireEvent.change(painel().getByLabelText(/^Nome/), { target: { value: 'Outro nome' } });

    fireEvent.click(item(/^020 —/));
    clicar('Continuar editando');
    expect(painel().getByLabelText(/^Nome/)).toHaveValue('Outro nome');

    fireEvent.click(item(/^020 —/));
    clicar('Descartar');
    expect(painel().getByLabelText(/^Nome/)).toHaveValue('Pessoal');
  });

  it('should say that the prazos of a Classe with children are in the children', async () => {
    await abrir();
    fireEvent.click(item(/^010 —/));

    expect(painel().getByText(/os prazos ficam nas filhas/i)).toBeInTheDocument();
  });

  it('should not offer the Classe itself nor its descendants as Classe mãe', async () => {
    await abrir();
    fireEvent.click(item(/^010\.1 —/));
    fireEvent.click(painel().getByLabelText('Classe mãe'));

    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Nenhuma (Classe raiz)',
      '010 — Administração geral',
      '010.2 — Vale-refeição',
      '020 — Pessoal',
    ]);
  });

  it('should move the focus to the next Classe after removing one', async () => {
    api.delete.mockResolvedValue(undefined);
    await abrir();
    fireEvent.click(item(/^010\.2 —/));
    clicar('Remover');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }));

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/classes/antiga', expect.anything()));
    await waitFor(() => expect(focado()).toBe('020'));
    expect(screen.queryByRole('region', { name: /^010\.2/ })).not.toBeInTheDocument();
  });

  it('should open full screen on a phone and keep the typed values when the screen turns', async () => {
    larga = false;
    await abrir();
    fireEvent.click(item(/^010\.2 —/));
    const janela = screen.getByRole('dialog', { name: '010.2 — Vale-refeição' });
    fireEvent.change(within(janela).getByLabelText(/^Nome/), { target: { value: 'Outro nome' } });

    redimensionar(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(painel().getByLabelText(/^Nome/)).toHaveValue('Outro nome');
    redimensionar(false);
    expect(within(screen.getByRole('dialog')).getByLabelText(/^Nome/)).toHaveValue('Outro nome');
  });

  it('should ask before the link of the phone window loses unsaved changes', async () => {
    larga = false;
    await abrir();
    fireEvent.click(item(/^010\.2 —/));
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: 'Outro nome' } });
    fireEvent.click(screen.getByRole('link', { name: /Tabela de Temporalidade/ }));
    expect(push).not.toHaveBeenCalled();

    clicar('Descartar');
    expect(push).toHaveBeenCalledWith('/documents/temporalidade?classe=antiga');
  });

  it('should show and select a Classe just created, inside its Classe mãe', async () => {
    const nova = classe({ id: 'nova', codigo: '010.1.2', nome: 'Circulares', classeMaeId: 'normas' });
    api.post.mockImplementation(async () => {
      plano = [...PLANO, nova];
      return nova;
    });
    await abrir();
    clicar('Nova Classe');
    const janela = within(screen.getByRole('dialog', { name: 'Nova Classe' }));
    fireEvent.change(janela.getByLabelText(/^Código/), { target: { value: '010.1.2' } });
    fireEvent.change(janela.getByLabelText(/^Nome/), { target: { value: 'Circulares' } });
    fireEvent.click(janela.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('treeitem', { name: /^010\.1\.2 —/ })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('quem pode editar', () => {
  it('should only show the data to someone without the permission', async () => {
    entrar({ role: 'VIEWER', permissoesDaEmpresa: [] });
    await abrir();

    expect(screen.queryByRole('button', { name: 'Nova Classe' })).not.toBeInTheDocument();
    fireEvent.click(item(/^020 —/));
    expect(painel().queryByRole('textbox')).not.toBeInTheDocument();
    expect(painel().queryByRole('button')).not.toBeInTheDocument();
    expect(painel().getByText('Recursos Humanos')).toBeInTheDocument();
    expect(painel().getByRole('link', { name: /Tabela de Temporalidade/ })).toBeInTheDocument();
  });

  it('should let who has only the permission edit, choosing among every departamento, and name a mãe they cannot see', async () => {
    entrar({ role: 'VIEWER' });
    plano = [classe({ id: 'solta', codigo: '030.1', nome: 'Solta', classeMaeId: 'oculta', departamentoIds: [RH.id, 'dep-x'] })];
    await abrir();
    fireEvent.click(item(/^030\.1 —/));

    expect(screen.getByLabelText('Classe mãe')).toHaveTextContent('Fora do seu acesso');
    expect(await screen.findByText('Recursos Humanos')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/departments', expect.anything());
  });
});

describe('RED', () => {
  beforeEach(() => entrar({ modoUso: 'RED' }));

  it('should be called Categorias and say nothing about Classe, prazos, Fase or Destinação', async () => {
    await abrir();
    expect(screen.getByRole('heading', { name: 'Categorias' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nova categoria' })).toBeInTheDocument();
    fireEvent.click(item(/^010 —/));

    const proibido = /classe|classifica|prazo|temporalidade|\bfases?\b|destina/i;
    expect(document.body.textContent).not.toMatch(proibido);
    for (const el of document.body.querySelectorAll('[aria-label], [placeholder]')) {
      expect(`${el.getAttribute('aria-label')} ${el.getAttribute('placeholder')}`).not.toMatch(proibido);
    }
    clicar('Remover');
    expect(screen.getByRole('dialog').textContent).not.toMatch(proibido);
  });

  it.each([
    ['CODIGO_DUPLICADO', 'Texto da API', 'Já existe uma categoria com este código.'],
    ['TEM_TEMPORALIDADE', 'Texto da API', 'Não é possível remover: a categoria guarda registros do modo GED.'],
    ['RECUSA_NOVA', 'Mensagem nova da API sobre a Classe', 'Erro ao remover categoria'],
    [undefined, 'Falha de rede', 'Falha de rede'],
  ])('should translate the refusal of the API: %s', async (recusa, daApi, naTela) => {
    api.delete.mockRejectedValue(new ApiError(daApi, 409, 'CONFLICT', recusa && { recusa }));
    await abrir();
    fireEvent.click(item(/^020 —/));
    clicar('Remover');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(naTela));
  });
});
