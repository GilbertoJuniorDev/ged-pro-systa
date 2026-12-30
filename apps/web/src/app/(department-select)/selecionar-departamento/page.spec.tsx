import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { redirect } from 'next/navigation';
import type { MeResponseDto } from '@ged/types';
import { apiClient } from '@/lib/api-client';
import { auth } from '@/lib/auth';
import { perfilCom } from '../../../../test/perfil';
import SelecionarDepartamentoPage from './page';

jest.mock('@/lib/auth', () => ({ auth: jest.fn() }));
jest.mock('@/lib/api-client', () => ({ ...jest.requireActual<object>('@/lib/api-client'), apiClient: { get: jest.fn() } }));
jest.mock('next/navigation', () => ({
  redirect: jest.fn(),
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));
jest.mock('next-auth/react', () => ({ signOut: jest.fn(), useSession: () => ({ update: jest.fn() }) }));
jest.mock('@/components/branding/logo', () => ({ Logo: () => null }));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };
const get = jest.mocked(apiClient.get);
const desenhar = (tela: ReactElement) => render(<QueryClientProvider client={new QueryClient()}>{tela}</QueryClientProvider>);

beforeEach(() => {
  jest.resetAllMocks();
  (auth as jest.Mock).mockResolvedValue({
    user: { name: 'Maria', role: 'VIEWER', accessToken: 't', departamentoAtivo: null, temDepartamentos: true },
  });
});

describe('SelecionarDepartamentoPage', () => {
  it('should arrive with the icon, colour and sigla, all from the perfil of the person', async () => {
    get.mockResolvedValue(
      perfilCom([
        { ...FIN, sigla: 'FIN', icone: 'moedas', cor: 'verde', perfil: { id: 'p1', nome: 'Gestor' } },
        { ...RH, perfil: null },
      ]),
    );
    desenhar(await SelecionarDepartamentoPage());

    const fin = screen.getByRole('button', { name: 'Financeiro' });
    // O perfil também é o que o perfil da pessoa diz; sem um no departamento, ela acessa todos.
    expect(fin).toHaveAccessibleDescription(/^FIN Perfil: Gestor/);
    expect(screen.getByRole('button', { name: 'Recursos Humanos' })).toHaveTextContent('Todos os departamentos');
    expect(fin.querySelector('[data-icone="moedas"][data-cor="verde"]')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recursos Humanos' })).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/auth/me', expect.objectContaining({ token: 't' }));
  });

  it.each<[string, Partial<MeResponseDto>, string]>([
    ['who only manages departamentos', { permissoesDaEmpresa: ['GERENCIAR_DEPARTAMENTOS'] }, '/configuracoes'],
    ['an Administrador of an instance without departamentos', { role: 'ADMIN', permissoesDaEmpresa: ['ACESSAR_TODOS_DEPARTAMENTOS', 'GERENCIAR_DEPARTAMENTOS'] }, '/admin/departamentos'],
    ['the Super Admin of an instance without departamentos', { role: 'SUPER_ADMIN' }, '/admin/departamentos'],
  ])('should offer the way to the Configurações to %s', async (_caso, perfil, href) => {
    get.mockResolvedValue(perfilCom([], perfil));
    desenhar(await SelecionarDepartamentoPage());

    expect(screen.getByRole('link', { name: 'Abrir Configurações' })).toHaveAttribute('href', href);
  });

  it('should say that the departamentos could not be read when the API does not answer', async () => {
    get.mockRejectedValue(new Error('fora do ar'));
    desenhar(await SelecionarDepartamentoPage());

    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar os seus departamentos.');
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
  });

  it.each([
    ['one left', [FIN], true],
    ['others left', [FIN, { id: 'dept-jur', nome: 'Jurídico' }], true],
    ['the departamento available again', [FIN, RH], false],
  ])('should tell what happened to who lost the departamento while working, with %s', async (_caso, restantes, avisa) => {
    (auth as jest.Mock).mockResolvedValue({
      user: { name: 'Maria', accessToken: 't', departamentoAtivo: null, departamentoPerdido: RH, temDepartamentos: true },
    });
    get.mockResolvedValue(perfilCom(restantes));
    desenhar(await SelecionarDepartamentoPage());

    expect(redirect).not.toHaveBeenCalled();
    expect(screen.queryAllByRole('alert').map((aviso) => aviso.textContent)).toEqual(
      avisa ? [expect.stringContaining('Você não pode mais trabalhar em Recursos Humanos')] : [],
    );
    expect(screen.getByRole('button', { name: 'Financeiro' })).toBeInTheDocument();
  });

  it('should not ask to choose when the session is already in the only departamento', async () => {
    (auth as jest.Mock).mockResolvedValue({ user: { accessToken: 't', departamentoAtivo: FIN, temDepartamentos: true } });
    get.mockResolvedValue(perfilCom([FIN]));
    desenhar(await SelecionarDepartamentoPage());

    expect(redirect).toHaveBeenCalledWith('/');
  });
});
