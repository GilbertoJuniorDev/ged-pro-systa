import { useEffect, useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { rememberedDepartmentOf, rememberedDepartments } from '@/lib/last-department';
import { DashboardShell } from './dashboard-shell';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ usePathname: jest.fn(), useRouter: jest.fn() }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), info: jest.fn() } }));
jest.mock('./sidebar', () => ({ Sidebar: () => null }));

const FIN = { id: 'dept-fin', nome: 'Financeiro', sigla: 'FIN', icone: 'calculadora', cor: 'verde' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };

const replace = jest.fn();
const update = jest.fn();
let sessionUser: Record<string, unknown>;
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
  <DashboardShell user={{ name: 'Maria' }}>
    <Tela />
  </DashboardShell>
);

function abrir(path = '/documents/lixeira') {
  const [pathname = '', search = ''] = path.split('?');
  jest.mocked(usePathname).mockReturnValue(pathname);
  window.history.replaceState(null, '', search ? `${pathname}?${search}` : pathname);
  const view = render(tela());
  // Como o SessionProvider: a nova sessão chega a quem usa `useSession`.
  update.mockImplementation(({ selectedDepartmentId }: { selectedDepartmentId: string }) => {
    sessionUser = { ...sessionUser, selectedDepartmentId };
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
  sessionUser = {
    role: 'VIEWER',
    modoUso: 'RED',
    departamentos: [FIN, RH],
    selectedDepartmentId: FIN.id,
  };
  (useRouter as jest.Mock).mockReturnValue({ replace });
  (useSession as jest.Mock).mockImplementation(() => ({
    data: { user: sessionUser },
    status: 'authenticated',
    update,
  }));
});

// O nome de administrador vem de GET /departments; aqui basta a sessão.
jest.mock('@/hooks/use-departments', () => ({ useDepartments: () => ({ data: undefined }) }));

describe('Tarja', () => {
  it.each(['RED', 'GED'])('should tell the department and Modo %s', (modoUso) => {
    sessionUser = { ...sessionUser, modoUso };
    abrir();

    const tarja = screen.getByRole('region', { name: 'Departamento ativo' });
    expect(tarja).toHaveTextContent('Financeiro');
    expect(tarja).toHaveTextContent(`Modo ${modoUso}`);
  });

  it('should show the icon and colour of the department, and of each one in the list', () => {
    abrir();
    const icone = (dentro: Element) => {
      const { icone: nome, cor } = (dentro.querySelector('[data-icone]') as HTMLElement).dataset;
      return [nome, cor];
    };
    expect(icone(screen.getByRole('region', { name: 'Departamento ativo' }))).toEqual(['calculadora', 'verde']);

    fireEvent.click(screen.getByRole('button', { name: 'Trocar departamento' }));
    expect(icone(screen.getByRole('button', { name: 'Financeiro' }))).toEqual(['calculadora', 'verde']);
    expect(icone(screen.getByRole('button', { name: 'Recursos Humanos' }))).toEqual(['neutro', 'neutra']);
  });

  it('should not offer the switch to who has a single department', () => {
    sessionUser = { ...sessionUser, departamentos: [FIN] };
    abrir();

    expect(screen.getByText('Lista de Financeiro')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trocar departamento' })).not.toBeInTheDocument();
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
    sessionUser = { ...sessionUser, sub: 'maria' };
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

    sessionUser = { ...sessionUser, selectedDepartmentId: RH.id };
    act(() => view.rerender(tela()));

    expect(screen.getByLabelText('Campo')).toHaveValue('Contrato');
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('Recursos Humanos'));
  });
});

it('should leave the screen when the active department loses access', () => {
  const view = abrir();
  sessionUser = { ...sessionUser, departamentos: [RH, { id: 'dept-jur', nome: 'Jurídico' }] };
  act(() => view.rerender(tela()));

  expect(screen.queryByText(/^Lista de/)).not.toBeInTheDocument();
  expect(replace).toHaveBeenCalledWith('/selecionar-departamento');
});
