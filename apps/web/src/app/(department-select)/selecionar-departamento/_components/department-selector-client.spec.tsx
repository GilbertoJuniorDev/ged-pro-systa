import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { signOut, useSession } from 'next-auth/react';
import { toast } from 'sonner';
import type { PendenciasDoDepartamentoDto } from '@ged/types';
import { apiClient } from '@/lib/api-client';
import type { SelectableDepartment } from './department-cards';
import { DepartmentSelectorClient } from './department-selector-client';

const push = jest.fn();
const refresh = jest.fn();
const update = jest.fn();

jest.mock('next-auth/react', () => ({ signOut: jest.fn(), useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));
jest.mock('@/components/branding/logo', () => ({ Logo: () => null }));
jest.mock('@/lib/api-client', () => ({ apiClient: { get: jest.fn() } }));
const get = apiClient.get as jest.Mock;

const FIN = { id: 'dept-fin', nome: 'Financeiro', sigla: 'FIN', icone: 'calculadora', cor: 'verde', perfil: 'Gestor' } as const;
const RH = { id: 'dept-rh', nome: 'Recursos Humanos', sigla: 'RH', icone: null, cor: null, perfil: null };

const NOMES = ['Compras', 'Contabilidade', 'Diretoria', 'Jurídico', 'Logística', 'Marketing', 'Ouvidoria', 'Produção', 'Tecnologia'];
const muitos = (quantos: number) =>
  NOMES.slice(0, quantos).map((nome, i) => ({ id: `d${i}`, nome, sigla: `S${i}`, icone: null, cor: null, perfil: null }));

/** Um cliente por teste, sem as novas tentativas: a falha aparece na hora. */
let cliente: QueryClient;
function desenhar(tela: ReactElement) {
  return render(<QueryClientProvider client={cliente}>{tela}</QueryClientProvider>);
}

function abrir(departamentos: readonly SelectableDepartment[] | null) {
  return desenhar(<DepartmentSelectorClient departamentos={departamentos} semDepartamento="PEDIR_ACESSO" name="Maria" />);
}
const sessaoDe = (id: string) => ({ update, data: { user: { id, accessToken: `token-de-${id}` } } });
const linha = (departamentoId: string, vencidos: number | null = 0, paraClassificar: number | null = 0) => ({
  departamentoId,
  vencidos,
  paraClassificar,
});
const chegam = (...linhas: PendenciasDoDepartamentoDto[]) => get.mockResolvedValue(linhas);
const cartoes = () => screen.queryAllByRole('listitem').map((item) => within(item).getByRole('button'));

beforeEach(() => {
  jest.clearAllMocks();
  (useSession as jest.Mock).mockReturnValue(sessaoDe('maria'));
  cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Por omissão as contagens não chegam: nada do resto pode depender delas.
  get.mockReturnValue(new Promise(() => {}));
});

describe('DepartmentSelectorClient', () => {
  it('should enter the chosen department and offer no view without one', async () => {
    update.mockResolvedValue({ user: { departamentoAtivo: { id: RH.id, nome: RH.nome } } });
    abrir([FIN, RH]);

    expect(screen.queryByText(/visualização admin/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Recursos Humanos' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
    expect(update).toHaveBeenCalledWith({ selectedDepartmentId: RH.id });
  });

  it('should stay when the session refuses the department', async () => {
    update.mockResolvedValue({ user: { departamentoAtivo: null } });
    abrir([FIN, RH]);
    fireEvent.click(screen.getByRole('button', { name: 'Financeiro' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
  });

  it.each([
    ['ask for another', [FIN], /o departamento foi desativado ou o seu acesso a ele mudou\. Escolha outro para continuar\.$/],
    ['only say why, with none left', [], /o departamento foi desativado ou o seu acesso a ele mudou\.$/],
  ])('should tell who was working in a departamento that is no longer allowed, and %s', (_caso, restantes, texto) => {
    desenhar(
      <DepartmentSelectorClient departamentos={restantes} perdido="Recursos Humanos" semDepartamento="PEDIR_ACESSO" name="Maria" />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Você não pode mais trabalhar em Recursos Humanos');
    expect(screen.getByRole('alert')).toHaveTextContent(texto);
  });

  it('should say nothing of it to who comes to choose', () => {
    abrir([FIN, RH]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should tell a user without departments what to do, with a way out', () => {
    desenhar(<DepartmentSelectorClient departamentos={[]} semDepartamento="PEDIR_ACESSO" name="Maria" />);

    expect(screen.getByText(/Peça acesso a um administrador/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Abrir Configurações' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    expect(signOut).toHaveBeenCalledWith({ callbackUrl: '/login' });
  });

  it('should take an administrator without departments to the registration', () => {
    desenhar(<DepartmentSelectorClient departamentos={[]} semDepartamento="NENHUM_NO_SISTEMA" name="Admin" />);

    expect(screen.getByRole('link', { name: 'Abrir Configurações' })).toHaveAttribute(
      'href',
      '/admin/departamentos',
    );
  });

  it('should take who only has a perfil da empresa to the Configurações, and say how to work', () => {
    desenhar(<DepartmentSelectorClient departamentos={[]} semDepartamento="SO_CONFIGURACOES" name="Dora" />);

    expect(screen.getByText(/Você não tem perfil em nenhum departamento ativo/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir Configurações' })).toHaveAttribute('href', '/configuracoes');
  });

  it('should offer another try, and not say that there is no departamento, when the API does not answer', () => {
    abrir(null);

    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar os seus departamentos.');
    expect(screen.queryByText(/[Nn]enhum departamento|Não há departamento/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
  });

  it('should identify each department by name, with its icon, colour and sigla', () => {
    abrir([FIN, RH]);
    const [fin, rh] = cartoes();

    expect(fin).toHaveAccessibleName('Financeiro');
    expect(fin).toHaveAccessibleDescription('FIN Perfil: Gestor Contando pendências…');
    expect(fin?.querySelector('[data-icone="calculadora"][data-cor="verde"]')).toBeInTheDocument();
    expect(rh).toHaveAccessibleName('Recursos Humanos');
    expect(rh?.querySelector('[data-icone="neutro"][data-cor="neutra"]')).toBeInTheDocument();
  });

  it('should offer the search only with more than 8 departments', () => {
    abrir(muitos(8));
    expect(cartoes()).toHaveLength(8);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('should search by name or sigla, ignoring accents, and say when nothing is found', () => {
    abrir(muitos(9));
    const buscar = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });

    buscar('juri');
    expect(cartoes().map((cartao) => cartao.textContent)).toEqual([expect.stringContaining('Jurídico')]);
    buscar('s4');
    expect(cartoes().map((cartao) => cartao.textContent)).toEqual([expect.stringContaining('Logística')]);
    buscar('xyz');
    expect(cartoes()).toEqual([]);
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum departamento encontrado');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar busca' }));
    expect(cartoes()).toHaveLength(9);
  });

  describe('perfil e pendências em cada cartão', () => {
    const cartao = (nome: string) => screen.getByRole('button', { name: nome });

    it('should show the perfil of each departamento, or "Todos os departamentos" without one', () => {
      abrir([FIN, RH]);

      expect(cartao('Financeiro')).toHaveTextContent('Gestor');
      expect(cartao('Recursos Humanos')).toHaveTextContent('Todos os departamentos');
    });

    it('should let the person enter while the counts have not arrived, with no number', async () => {
      update.mockResolvedValue({ user: { departamentoAtivo: { id: FIN.id, nome: FIN.nome } } });
      abrir([FIN, RH]);

      expect(cartao('Financeiro')).toHaveTextContent('Contando pendências…');
      expect(cartao('Financeiro')).not.toHaveTextContent(/\d|Nenhuma/);
      fireEvent.click(cartao('Financeiro'));
      await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
    });

    it('should say each count, and only the ones the person has', async () => {
      chegam(linha(FIN.id, 2, 1), linha(RH.id, 1, null));
      abrir([FIN, RH]);

      await waitFor(() =>
        expect(cartao('Financeiro')).toHaveAccessibleDescription(
          'FIN Perfil: Gestor 2 documentos vencidos · 1 item para classificar',
        ),
      );
      expect(cartao('Recursos Humanos')).toHaveAccessibleDescription(
        'RH Perfil: Todos os departamentos 1 documento vencido',
      );
      expect(get).toHaveBeenCalledWith('/dashboard/pendencias', { token: 'token-de-maria' });
      expect(get).toHaveBeenCalledTimes(1);
    });

    it('should tell no pending items from unknown ones', async () => {
      chegam(linha(FIN.id), linha(RH.id, null, null));
      abrir([FIN, RH]);

      await waitFor(() => expect(cartao('Financeiro')).toHaveTextContent('Nenhuma pendência'));
      // Quem não abre nenhuma lista não vê contagem.
      expect(cartao('Recursos Humanos')).not.toHaveTextContent(/pendência|\d/i);
    });

    it('should keep the cards usable and say that the counts are unknown when they fail', async () => {
      get.mockRejectedValue(new Error('fora do ar'));
      update.mockResolvedValue({ user: { departamentoAtivo: { id: FIN.id, nome: FIN.nome } } });
      abrir([FIN, RH]);

      await waitFor(() => expect(cartao('Financeiro')).toHaveTextContent('Pendências indisponíveis'));
      expect(screen.queryByText(/Nenhuma pendência/)).not.toBeInTheDocument();
      expect(cartao('Financeiro')).not.toHaveTextContent(/\d/);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(toast.error).not.toHaveBeenCalled();
      fireEvent.click(cartao('Financeiro'));
      await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
    });

    it.each<[string, unknown]>([
      ['nothing', null],
      ['something that is not a list', {}],
      ['an empty line', [null]],
      ['lines without the counts', [{ departamentoId: FIN.id }]],
      ['a count that is not a number', [{ departamentoId: FIN.id, vencidos: '3', paraClassificar: null }]],
    ])('should keep the cards usable and say that the counts are unknown when the answer brings %s', async (_caso, resposta) => {
      get.mockResolvedValue(resposta);
      abrir([FIN]);

      const fin = cartao('Financeiro');
      await waitFor(() => expect(fin).toHaveTextContent('Pendências indisponíveis'));
      expect(fin).toBeEnabled();
      expect(refresh).not.toHaveBeenCalled();
    });

    it('should ask the departamentos again when the counts bring others', async () => {
      // O RH saiu do alcance da pessoa com a seleção aberta.
      chegam(linha(FIN.id));
      abrir([FIN, RH]);

      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
      expect(cartao('Recursos Humanos')).toHaveTextContent('Pendências indisponíveis');
    });

    it('should not ask the departamentos again when the counts bring the same', async () => {
      chegam(linha(RH.id), linha(FIN.id));
      abrir([FIN, RH]);

      await waitFor(() => expect(cartao('Financeiro')).toHaveTextContent('Nenhuma pendência'));
      expect(refresh).not.toHaveBeenCalled();
    });

    it('should count again when the person comes back to the selection', async () => {
      chegam(linha(FIN.id, 3));
      const { unmount } = abrir([FIN]);
      await waitFor(() => expect(cartao('Financeiro')).toHaveTextContent('3 documentos vencidos'));
      unmount();
      get.mockReturnValue(new Promise(() => {}));
      abrir([FIN]);

      // O número da visita anterior não aparece enquanto se conta de novo.
      await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
      expect(cartao('Financeiro')).toHaveTextContent('Contando pendências…');
    });

    it('should never show the counts of another person', async () => {
      chegam(linha(FIN.id, 3));
      abrir([FIN]);
      await waitFor(() => expect(cartao('Financeiro')).toHaveTextContent('3 documentos vencidos'));

      // Na mesma tela, com o mesmo cache, entra outra pessoa.
      (useSession as jest.Mock).mockReturnValue(sessaoDe('joao'));
      get.mockReturnValue(new Promise(() => {}));
      abrir([RH]);

      await waitFor(() => expect(get).toHaveBeenLastCalledWith('/dashboard/pendencias', { token: 'token-de-joao' }));
      expect(screen.getAllByRole('button', { name: 'Recursos Humanos' })[0]).toHaveTextContent('Contando pendências…');
    });

    it('should not ask for counts with no departamento', () => {
      abrir([]);
      expect(get).not.toHaveBeenCalled();
    });
  });
});
