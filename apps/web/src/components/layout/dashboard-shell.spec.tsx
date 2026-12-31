import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { usePathname, useRouter, useSearchParams, type ReadonlyURLSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import type { MeResponseDto } from '@ged/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { apiClient } from '@/lib/api-client';
import { rememberedDepartmentOf, rememberedDepartments } from '@/lib/last-department';
import { PerfilProvider } from '@/providers/perfil-provider';
import { perfilCom } from '../../../test/perfil';
import { DashboardShell } from './dashboard-shell';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ usePathname: jest.fn(), useRouter: jest.fn(), useSearchParams: jest.fn() }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), info: jest.fn() } }));
jest.mock('@/lib/api-client', () => ({
  apiClient: { get: jest.fn() },
  setDepartmentRefusedHandler: jest.fn(),
}));
jest.mock('./sidebar', () => ({ Sidebar: () => null }));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };
const PERFIL = perfilCom([{ ...FIN, icone: 'calculadora', cor: 'verde' }, RH], { modoUso: 'RED' });

const replace = jest.fn();
const update = jest.fn();
let sessionUser: Record<string, unknown>;
/** O que o servidor leu ao abrir a página; nulo se a API não respondeu. */
let inicial: MeResponseDto | null;
let queryClient: QueryClient;
const mounted = jest.fn();

/** Tela de trabalho com estado próprio: um campo que, preenchido, conta como não salvo. */
function Tela() {
  const { department } = useActiveDepartment();
  const [texto, setTexto] = useState('');
  useUnsavedChanges(texto !== '');
  useEffect(() => {
    mounted();
  }, []);
  return (
    <>
      <p>Lista de {department?.nome}</p>
      <input aria-label="Campo" value={texto} onChange={(event) => setTexto(event.target.value)} />
    </>
  );
}

const tela = () => (
  <QueryClientProvider client={queryClient}>
    <PerfilProvider inicial={inicial}>
      <DashboardShell user={{ name: 'Maria' }}>
        <Tela />
      </DashboardShell>
    </PerfilProvider>
  </QueryClientProvider>
);

function abrir(path = '/documents/lixeira') {
  const [pathname = '', search = ''] = path.split('?');
  jest.mocked(usePathname).mockReturnValue(pathname);
  jest.mocked(useSearchParams).mockReturnValue(new URLSearchParams(search) as unknown as ReadonlyURLSearchParams);
  window.history.replaceState(null, '', search ? `${pathname}?${search}` : pathname);
  const view = render(tela());
  // Como o SessionProvider: a nova sessão chega a quem usa `useSession`.
  update.mockImplementation(({ selectedDepartmentId }: { selectedDepartmentId?: string }) => {
    const escolhido = [FIN, RH].find(({ id }) => id === selectedDepartmentId);
    sessionUser = { ...sessionUser, ...(escolhido && { departamentoAtivo: escolhido }) };
    view.rerender(tela());
    return Promise.resolve({ user: sessionUser });
  });
  return view;
}

function escolher(nome: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Trocar departamento' }));
  fireEvent.click(screen.getByRole('button', { name: nome }));
}

beforeEach(() => {
  jest.clearAllMocks();
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  inicial = PERFIL;
  jest.mocked(apiClient.get).mockResolvedValue(PERFIL);
  sessionUser = {
    id: 'maria',
    sub: 'maria',
    accessToken: 't',
    superAdmin: false,
    modoUso: 'RED',
    permissoesDaEmpresa: [],
    departamentoAtivo: FIN,
    temDepartamentos: true,
    veDepartamentoInativo: false,
  };
  (useRouter as jest.Mock).mockReturnValue({ replace });
  (useSession as jest.Mock).mockImplementation(() => ({
    data: { user: sessionUser },
    status: 'authenticated',
    update,
  }));
});

describe('Tarja', () => {
  it.each(['RED', 'GED'] as const)('should tell the department and Modo %s', (modoUso) => {
    inicial = { ...PERFIL, modoUso };
    sessionUser = { ...sessionUser, modoUso };
    abrir();

    const tarja = screen.getByRole('region', { name: 'Departamento ativo' });
    expect(tarja).toHaveTextContent('Financeiro');
    expect(tarja).toHaveTextContent(`Modo ${modoUso}`);
  });

  const icone = (dentro: Element) => {
    const { icone: nome, cor } = (dentro.querySelector('[data-icone]') as HTMLElement).dataset;
    return [nome, cor];
  };
  const naTarja = () => icone(screen.getByRole('region', { name: 'Departamento ativo' }));

  it('should show the icon and colour of the department, and of each one in the list', () => {
    abrir();
    expect(naTarja()).toEqual(['calculadora', 'verde']);

    fireEvent.click(screen.getByRole('button', { name: 'Trocar departamento' }));
    expect(icone(screen.getByRole('button', { name: 'Financeiro' }))).toEqual(['calculadora', 'verde']);
    expect(icone(screen.getByRole('button', { name: 'Recursos Humanos' }))).toEqual(['neutro', 'neutra']);
  });

  it('should follow the switch, without asking the API again', async () => {
    abrir();
    await waitFor(() => expect(naTarja()).toEqual(['calculadora', 'verde']));
    escolher('Recursos Humanos');
    await waitFor(() => expect(naTarja()).toEqual(['neutro', 'neutra']));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Trocar departamento' })).toBeEnabled());
    escolher('Financeiro');
    await waitFor(() => expect(naTarja()).toEqual(['calculadora', 'verde']));
    expect(apiClient.get).not.toHaveBeenCalled();
  });

  it('should not offer the switch to who has a single department', () => {
    inicial = perfilCom([FIN], { modoUso: 'RED' });
    abrir();

    expect(screen.getByText('Lista de Financeiro')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trocar departamento' })).not.toBeInTheDocument();
  });

  describe('busca na lista de departamentos', () => {
    const SIGLAS = ['Almoxarifado', 'Compras', 'Jurídico', 'Logística', 'Ouvidoria', 'Protocolo', 'Tesouraria'].map(
      (nome, i) => ({ id: `dept-${i}`, nome, sigla: `S${i}` }),
    );
    const abrirCom = (quantos: number) => {
      inicial = perfilCom([FIN, RH, ...SIGLAS].slice(0, quantos), { modoUso: 'RED' });
      abrir();
      fireEvent.click(screen.getByRole('button', { name: 'Trocar departamento' }));
    };
    const campo = () => screen.queryByRole('textbox', { name: 'Buscar departamento…' });
    const buscar = (value: string) =>
      fireEvent.change(screen.getByRole('textbox', { name: 'Buscar departamento…' }), { target: { value } });
    const opcoes = () =>
      within(screen.getByRole('list', { name: 'Departamentos' })).queryAllByRole('button').map((b) => b.textContent);

    it('should offer it only with more than 8 departments, like the selection', () => {
      abrirCom(8);
      expect(campo()).not.toBeInTheDocument();
      expect(opcoes()).toHaveLength(8);
    });

    it('should find by name or sigla, ignoring accents and case, and switch to the one found', async () => {
      abrirCom(9);
      buscar('JURI');
      expect(opcoes()).toEqual(['Jurídico']);
      buscar('s3');
      expect(opcoes()).toEqual(['Logística']);
      buscar('recursos');
      fireEvent.click(screen.getByRole('button', { name: 'Recursos Humanos' }));
      await waitFor(() => expect(screen.getByText('Lista de Recursos Humanos')).toBeInTheDocument());
    });

    it('should say when nothing is found, and start clean when opened again', () => {
      abrirCom(9);
      buscar('xyz');
      expect(opcoes()).toEqual([]);
      expect(screen.getByText('Nenhum departamento encontrado para “xyz”.')).toHaveAttribute('role', 'status');
      fireEvent.keyDown(document, { key: 'Escape' });
      fireEvent.click(screen.getByRole('button', { name: 'Trocar departamento' }));
      expect(campo()).toHaveValue('');
      expect(opcoes()).toHaveLength(9);
    });
  });

  it('should list the departments and mark the active one', () => {
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Trocar departamento' }));

    expect(screen.getByRole('button', { name: 'Financeiro' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'Recursos Humanos' })).not.toHaveAttribute('aria-current');
  });
});

describe('troca de departamento', () => {
  it('should remember the department in use on this device, for this user', async () => {
    window.localStorage.clear();
    abrir();
    expect(rememberedDepartmentOf(rememberedDepartments(), 'maria')).toBe(FIN.id);

    escolher('Recursos Humanos');
    await waitFor(() => expect(rememberedDepartmentOf(rememberedDepartments(), 'maria')).toBe(RH.id));
  });

  it('should mount the work screen again, in the new department', async () => {
    abrir();
    escolher('Recursos Humanos');

    expect(await screen.findByText('Lista de Recursos Humanos')).toBeInTheDocument();
    expect(update).toHaveBeenCalledWith({ selectedDepartmentId: RH.id });
    await waitFor(() => expect(mounted).toHaveBeenCalledTimes(2));
    expect(replace).not.toHaveBeenCalled();
  });

  it('should leave the filters and the open item of the previous department', async () => {
    abrir('/documents?view=documentos&page=3&classe=c1&depto=dept-fin');
    escolher('Recursos Humanos');

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/documents?view=documentos'));
  });

  it('should keep a Configurações screen as it is, even with typed data', async () => {
    abrir('/admin/users');
    fireEvent.change(screen.getByLabelText('Campo'), { target: { value: 'Maria' } });
    escolher('Recursos Humanos');

    expect(await screen.findByText('Lista de Recursos Humanos')).toBeInTheDocument();
    expect(screen.getByLabelText('Campo')).toHaveValue('Maria');
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it('should ask before discarding typed data', async () => {
    abrir();
    fireEvent.change(screen.getByLabelText('Campo'), { target: { value: 'Contrato' } });

    escolher('Recursos Humanos');
    expect(screen.getByRole('dialog', { name: 'Descartar alterações?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }));
    expect(update).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Campo')).toHaveValue('Contrato');

    escolher('Recursos Humanos');
    fireEvent.click(screen.getByRole('button', { name: 'Descartar e trocar' }));
    expect(await screen.findByText('Lista de Recursos Humanos')).toBeInTheDocument();
    expect(screen.getByLabelText('Campo')).toHaveValue('');
  });

  it('should change nothing when the active department is chosen again', () => {
    abrir();
    fireEvent.change(screen.getByLabelText('Campo'), { target: { value: 'Contrato' } });
    escolher('Financeiro');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Campo')).toHaveValue('Contrato');
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it('should stay and tell when the session refuses the switch', async () => {
    abrir();
    update.mockResolvedValue({ user: sessionUser });
    escolher('Recursos Humanos');

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByText('Lista de Financeiro')).toBeInTheDocument();
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it('should keep typed data and tell when another tab switched', () => {
    const view = abrir();
    fireEvent.change(screen.getByLabelText('Campo'), { target: { value: 'Contrato' } });

    sessionUser = { ...sessionUser, departamentoAtivo: RH };
    act(() => view.rerender(tela()));

    expect(screen.getByLabelText('Campo')).toHaveValue('Contrato');
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('Recursos Humanos'));
  });
});

it('should leave the screen when the active department loses access', () => {
  const view = abrir();
  sessionUser = { ...sessionUser, departamentoAtivo: null };
  act(() => view.rerender(tela()));

  expect(screen.queryByText(/^Lista de/)).not.toBeInTheDocument();
  expect(replace).toHaveBeenCalledWith('/selecionar-departamento');
});

it('should open the link to an item to who has a perfil only in an inactive departamento', () => {
  sessionUser = { ...sessionUser, departamentoAtivo: null, temDepartamentos: false, veDepartamentoInativo: true };
  inicial = perfilCom([], { modoUso: 'RED', veDepartamentoInativo: true });
  jest.mocked(apiClient.get).mockResolvedValue(inicial);
  const view = abrir('/documents?dossie=d1');

  expect(screen.getByText(/^Lista de/)).toBeInTheDocument();
  expect(replace).not.toHaveBeenCalled();
  view.unmount();

  abrir('/documents');
  expect(screen.queryByText(/^Lista de/)).not.toBeInTheDocument();
  expect(replace).toHaveBeenCalledWith('/selecionar-departamento');
});

describe('sem o perfil', () => {
  beforeEach(() => {
    inicial = null;
  });

  it('should hold the work screen until it is known what the person can do', async () => {
    abrir();
    expect(screen.queryByText(/^Lista de/)).not.toBeInTheDocument();

    expect(await screen.findByText('Lista de Financeiro')).toBeInTheDocument();
    expect(apiClient.get).toHaveBeenCalledTimes(1);
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it('should say that it failed, and open the screen when the new try works', async () => {
    // Uma recusa: fora do ar, a leitura ainda tentaria sozinha por alguns segundos.
    jest.mocked(apiClient.get).mockRejectedValueOnce(Object.assign(new Error('recusada'), { statusCode: 403 }));
    abrir();

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os seus departamentos.');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Lista de Financeiro')).toBeInTheDocument();
  });

  it('should not hold the Configurações, which do not depend on a departamento', () => {
    jest.mocked(apiClient.get).mockReturnValue(new Promise(() => undefined));
    abrir('/admin/users');

    expect(screen.getByLabelText('Campo')).toBeInTheDocument();
  });
});
