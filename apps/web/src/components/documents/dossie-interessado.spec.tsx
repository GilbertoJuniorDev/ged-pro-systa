import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CreateDossieDialog } from './create-dossie-dialog';
import { EditDossieDialog } from './edit-dossie-dialog';
import { useCreateDossie, useUpdateDossie } from '../../hooks/use-dossies';
import type { DossieDto } from '../../types';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('../../hooks/use-dossies', () => ({
  useCreateDossie: jest.fn(),
  useUpdateDossie: jest.fn(),
}));
jest.mock('../../hooks/use-arquivos', () => ({
  useArquivos: jest.fn().mockReturnValue({ data: { data: [] } }),
}));
jest.mock('../../hooks/use-departments', () => ({
  useDepartments: jest.fn().mockReturnValue({
    data: [{ id: '11111111-1111-4111-8111-111111111111', nome: 'Financeiro' }],
  }),
}));

const DEPT = '11111111-1111-4111-8111-111111111111';
const { useSession } = jest.requireMock('next-auth/react') as { useSession: jest.Mock };
const mutate = jest.fn();

const dossie: DossieDto = {
  id: 'dossie-1',
  nome: 'Processo 123',
  descricao: null,
  isActive: true,
  departamentoId: DEPT,
  arquivoId: null,
  nivelAcesso: 'RESTRITO',
  interessadoNome: 'Empresa Ltda',
  interessadoDocumento: '11222333000181',
  documentsCount: 0,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

beforeEach(() => {
  (useCreateDossie as jest.Mock).mockReturnValue({ mutate, isPending: false });
  (useUpdateDossie as jest.Mock).mockReturnValue({ mutate, isPending: false });
  useSession.mockReturnValue({
    data: { user: { role: 'ADMIN', selectedDepartmentId: DEPT, departamentos: [] } },
    status: 'authenticated',
  });
});

afterEach(() => jest.clearAllMocks());

describe('Interessado do Dossiê', () => {
  it('envia o Interessado ao criar o Dossiê, com o CPF/CNPJ só com dígitos', async () => {
    render(<CreateDossieDialog onClose={jest.fn()} />);
    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Processo 123' } });
    fireEvent.change(screen.getByLabelText('Interessado'), { target: { value: 'Maria da Silva' } });
    fireEvent.change(screen.getByLabelText('CPF/CNPJ do Interessado'), {
      target: { value: '52998224725' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Criar Dossiê' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toMatchObject({
      interessadoNome: 'Maria da Silva',
      interessadoDocumento: '52998224725',
    });
  });

  it('mostra o Interessado atual ao editar e permite removê-lo', async () => {
    render(<EditDossieDialog dossie={dossie} onClose={jest.fn()} />);
    expect(screen.getByLabelText('CPF/CNPJ do Interessado')).toHaveValue('11.222.333/0001-81');

    fireEvent.change(screen.getByLabelText('Interessado'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('CPF/CNPJ do Interessado'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar/ }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0].payload).toMatchObject({
      interessadoNome: null,
      interessadoDocumento: null,
    });
  });
});
