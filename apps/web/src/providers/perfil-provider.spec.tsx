import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import type { MeResponseDto } from '@ged/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { usePerfil } from '@/hooks/use-perfil';
import { usePermissions } from '@/hooks/use-permissions';
import { activeDepartmentHeader } from '@/lib/active-department-header';
import { apiClient, setDepartmentRefusedHandler } from '@/lib/api-client';
import { perfilCom } from '../../test/perfil';
import { PerfilProvider } from './perfil-provider';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/lib/api-client', () => ({ apiClient: { get: jest.fn() }, setDepartmentRefusedHandler: jest.fn() }));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };
const get = jest.mocked(apiClient.get);
const update = jest.fn();
let user: Record<string, unknown>;

function Tela() {
  const { falhou, tentarDeNovo } = usePerfil();
  const { temNoDepartamento } = usePermissions();
  const { departments } = useActiveDepartment();
  if (falhou) return <button type="button" onClick={tentarDeNovo}>Falhou</button>;
  return (
    <>
      <p>{temNoDepartamento('PROTOCOLAR') ? 'Pode protocolar' : 'Só consulta'}</p>
      <p>{departments.map(({ nome }) => nome).join(', ')}</p>
    </>
  );
}

async function abrir(inicial: MeResponseDto | null) {
  const client = new QueryClient();
  const tela = () => (
    <QueryClientProvider client={client}>
      <PerfilProvider inicial={inicial}><Tela /></PerfilProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(tela());
  await passar(0);
  return { rerender: () => rerender(tela()) };
}

const passar = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

const CONSULTA_NO_FIN = perfilCom([{ ...FIN, permissoes: ['VISUALIZAR'] }, RH]);
const GESTOR_NO_FIN = perfilCom([FIN, RH]);

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  user = {
    id: 'u1', accessToken: 't', superAdmin: false, permissoesDaEmpresa: [], modoUso: 'GED',
    departamentoAtivo: FIN, temDepartamentos: true, veDepartamentoInativo: false,
  };
  jest.mocked(useSession as jest.Mock).mockImplementation(() => ({ data: { user }, status: 'authenticated', update }));
});

afterEach(() => {
  jest.useRealTimers();
});

it('should send the active departamento with what the screens ask, and follow the switch', async () => {
  const enviados: (string | undefined)[] = [];
  get.mockImplementation(() => {
    enviados.push(activeDepartmentHeader()['X-Departamento-Ativo']);
    return Promise.resolve(CONSULTA_NO_FIN);
  });
  const { rerender } = await abrir(null);
  user = { ...user, departamentoAtivo: RH };
  rerender();
  await passar(45_000);

  expect(enviados).toEqual(['dept-fin', 'dept-rh']);
});

it('should open with the perfil the server already read, without asking again', async () => {
  await abrir(CONSULTA_NO_FIN);

  expect(screen.getByText('Só consulta')).toBeInTheDocument();
  expect(screen.getByText('Financeiro, Recursos Humanos')).toBeInTheDocument();
  expect(get).not.toHaveBeenCalled();
});

it('should read the perfil by itself when the server could not', async () => {
  get.mockResolvedValue(GESTOR_NO_FIN);
  await abrir(null);

  expect(screen.getByText('Pode protocolar')).toBeInTheDocument();
  expect(get).toHaveBeenCalledWith('/auth/me', expect.objectContaining({ token: 't' }));
});

it('should tell the screens when the perfil could not be read at all', async () => {
  get.mockRejectedValue(new Error('fora do ar'));
  await abrir(null);
  await passar(10_000);

  expect(screen.getByText('Falhou')).toBeInTheDocument();
});

describe('com o acesso à API vencido', () => {
  /** A API só responde a quem chega com o acesso novo, que a sessão dá quando lhe pedem. */
  function vencerAcesso() {
    get.mockImplementation((_rota, opcoes) =>
      opcoes?.token === 'novo'
        ? Promise.resolve(GESTOR_NO_FIN)
        : Promise.reject(Object.assign(new Error('vencido'), { statusCode: 401 })),
    );
  }

  it('should not renew the session by itself, on a screen left open', async () => {
    vencerAcesso();
    await abrir(CONSULTA_NO_FIN);

    await passar(50_000);

    expect(get).toHaveBeenCalledTimes(1); // repetir com o mesmo acesso não adianta
    expect(update).not.toHaveBeenCalled();
  });

  it('should read the perfil as soon as the session is renewed', async () => {
    vencerAcesso();
    const { rerender } = await abrir(CONSULTA_NO_FIN);
    await passar(50_000);

    user = { ...user, accessToken: 'novo' };
    rerender();
    await passar(0);

    expect(screen.getByText('Pode protocolar')).toBeInTheDocument();
  });

  it('should renew it when the person tries again after the API was down', async () => {
    get.mockRejectedValue(new Error('fora do ar'));
    const { rerender } = await abrir(null);
    await passar(10_000);
    vencerAcesso();
    update.mockImplementation(async () => {
      user = { ...user, accessToken: 'novo' };
      rerender();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Falhou' }));
    await passar(0);

    expect(screen.getByText('Pode protocolar')).toBeInTheDocument();
  });
});

it('should leave the session alone when a new try finds the API still down', async () => {
  get.mockRejectedValue(new Error('fora do ar'));
  await abrir(null);
  await passar(10_000);

  fireEvent.click(screen.getByRole('button', { name: 'Falhou' }));
  await passar(10_000);

  expect(update).not.toHaveBeenCalled();
});

it('should show a change of perfil within a minute, on a screen left open', async () => {
  await abrir(CONSULTA_NO_FIN);
  get.mockResolvedValue(GESTOR_NO_FIN);

  await passar(59_000);

  expect(screen.getByText('Pode protocolar')).toBeInTheDocument();
  expect(update).not.toHaveBeenCalled(); // nada do que a sessão guarda mudou
});

it('should keep the last perfil while the API does not answer', async () => {
  await abrir(GESTOR_NO_FIN);
  get.mockRejectedValue(new Error('fora do ar'));

  await passar(120_000);

  expect(screen.getByText('Pode protocolar')).toBeInTheDocument();
});

it('should read the perfil at once when the API refuses the departamento, without waiting for the next reading', async () => {
  await abrir(GESTOR_NO_FIN);
  const recusado = jest.mocked(setDepartmentRefusedHandler).mock.calls.flatMap(([handler]) => handler ?? []).at(-1);
  get.mockResolvedValue(perfilCom([RH]));

  // Várias consultas da mesma tela são recusadas juntas.
  recusado?.();
  recusado?.();
  await passar(0);

  expect(screen.getByText('Recursos Humanos')).toBeInTheDocument();
  expect(update).toHaveBeenCalledTimes(1);
  expect(update).toHaveBeenCalledWith({});
});

describe('o que a sessão também guarda', () => {
  it.each<[string, MeResponseDto]>([
    ['the departamento was lost', perfilCom([RH, { id: 'dept-jur', nome: 'Jurídico' }])],
    ['the departamento has a new name', perfilCom([{ ...FIN, nome: 'Finanças' }, RH])],
    ['the last departamento was lost', perfilCom([])],
    ['the perfil da empresa changed', perfilCom([FIN, RH], { permissoesDaEmpresa: ['GERENCIAR_DEPARTAMENTOS'] })],
    ['the Modo de uso changed', perfilCom([FIN, RH], { modoUso: 'RED' })],
  ])('should be read again when %s', async (_caso, novo) => {
    await abrir(GESTOR_NO_FIN);
    get.mockResolvedValue(novo);

    await passar(59_000);

    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith({});
  });
});
