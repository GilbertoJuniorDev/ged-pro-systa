import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useRouter } from 'next/navigation';
import { UploadDocumentForm } from './upload-document-form';
import { useUploadDocument } from '../../hooks/use-documents';
import { useDepartments } from '../../hooks/use-departments';
import { useClasses } from '../../hooks/use-classes';
import { useDossieOptions } from '../../hooks/use-dossies';

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
}));

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

jest.mock('../../hooks/use-documents', () => ({
  useUploadDocument: jest.fn(),
}));

jest.mock('../../hooks/use-departments', () => ({
  useDepartments: jest.fn(),
}));

jest.mock('../../hooks/use-classes', () => ({
  useClasses: jest.fn(),
}));

jest.mock('../../hooks/use-dossies', () => ({
  useDossieOptions: jest.fn(),
}));

jest.mock('../../hooks/use-users', () => ({
  useUsers: jest.fn().mockReturnValue({ data: [] }),
}));

const { useSession } = jest.requireMock('next-auth/react') as { useSession: jest.Mock };

function classe(
  id: string,
  codigo: string,
  nome: string,
  extra: { folha?: boolean; departamentoIds?: string[] } = {},
) {
  return {
    id,
    codigo,
    nome,
    descricao: null,
    isActive: true,
    classeMaeId: null,
    departamentoIds: extra.departamentoIds ?? [],
    folha: extra.folha ?? true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const PLANO = [
  classe('classe-mae', '01', 'Administração', { folha: false }),
  classe('classe-fin', '01.1', 'Contratos', { departamentoIds: ['dept-1'] }),
  classe('classe-rh', '01.2', 'Admissões', { departamentoIds: ['dept-rh'] }),
];

const mockPush = jest.fn();
const mockMutate = jest.fn();

function setup({
  role = 'VIEWER',
  selectedDepartmentId,
}: { role?: string; selectedDepartmentId?: string } = {}) {
  (useRouter as jest.Mock).mockReturnValue({ push: mockPush });
  (useUploadDocument as jest.Mock).mockReturnValue({ mutate: mockMutate, isPending: false });
  (useDepartments as jest.Mock).mockReturnValue({
    data: [{ id: 'dept-1', nome: 'Financeiro' }],
  });
  (useClasses as jest.Mock).mockReturnValue({ data: PLANO });
  (useDossieOptions as jest.Mock).mockReturnValue({
    data: [{ id: 'dossie-1', nome: 'Processo 123' }],
  });
  useSession.mockReturnValue({
    data: {
      user: {
        role,
        accessToken: 'test-token',
        selectedDepartmentId,
        departamentos: [{ id: 'dept-1', nome: 'Financeiro' }],
      },
    },
    status: 'authenticated',
  });
}

function attachFile(container: HTMLElement) {
  const fileInput = container.querySelector('input[type="file"]');
  if (!fileInput) throw new Error('file input not found');
  const file = new File(['conteudo'], 'contrato.pdf', { type: 'application/pdf' });
  fireEvent.change(fileInput, { target: { files: [file] } });
  return file;
}

describe('UploadDocumentForm', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('submits with only the file when no other field is filled (upload só repositório)', async () => {
    setup();
    const { container } = render(<UploadDocumentForm />);
    const file = attachFile(container);

    fireEvent.click(screen.getByRole('button', { name: 'Protocolar Documento' }));

    await waitFor(() => expect(mockMutate).toHaveBeenCalledTimes(1));
    const [payload] = mockMutate.mock.calls[0] as [Record<string, unknown>, unknown];
    expect(payload.file).toBe(file);
    expect(payload).toMatchObject({
      nome: undefined,
      descricao: undefined,
      validade: undefined,
      departamentoId: undefined,
      classeId: undefined,
      dossieId: undefined,
      destaque: false,
      exigeCadastro: false,
      accessDepartamentoIds: [],
      accessUserIds: [],
    });
  });

  it('shows an error and does not submit when no file is attached', async () => {
    setup();
    render(<UploadDocumentForm />);

    fireEvent.click(screen.getByRole('button', { name: 'Protocolar Documento' }));

    expect(await screen.findByText('Selecione um documento para protocolar')).toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('offers "Nenhum (apenas repositório)" as a department option and leaves the Classe combobox disabled until one is chosen', () => {
    setup({ role: 'ADMIN' });
    render(<UploadDocumentForm />);

    fireEvent.click(screen.getByRole('button', { name: 'Selecione o departamento' }));
    expect(screen.getByRole('option', { name: 'Nenhum (apenas repositório)' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Selecione um departamento primeiro' }),
    ).toBeDisabled();
  });

  it('classifica o documento escolhendo departamento e uma Classe folha permitida a ele', async () => {
    setup({ role: 'ADMIN' });
    const { container } = render(<UploadDocumentForm />);
    const file = attachFile(container);

    fireEvent.click(screen.getByRole('button', { name: 'Selecione o departamento' }));
    fireEvent.click(screen.getByRole('option', { name: 'Financeiro' }));

    const classeTrigger = screen.getByRole('button', { name: 'Selecione a Classe' });
    expect(classeTrigger).not.toBeDisabled();
    fireEvent.click(classeTrigger);
    expect(screen.queryByRole('option', { name: '01 — Administração' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '01.2 — Admissões' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: '01.1 — Contratos' }));

    fireEvent.click(screen.getByRole('button', { name: 'Protocolar Documento' }));

    await waitFor(() => expect(mockMutate).toHaveBeenCalledTimes(1));
    const [payload] = mockMutate.mock.calls[0] as [Record<string, unknown>, unknown];
    expect(payload.file).toBe(file);
    expect(payload).toMatchObject({
      departamentoId: 'dept-1',
      classeId: 'classe-fin',
    });
    expect(payload).not.toHaveProperty('serieId');
  });

  it('documento em Dossiê usa a Classe do Dossiê: não envia classeId', async () => {
    setup({ role: 'ADMIN' });
    const { container } = render(<UploadDocumentForm />);
    attachFile(container);

    fireEvent.click(screen.getByRole('button', { name: 'Selecione o departamento' }));
    fireEvent.click(screen.getByRole('option', { name: 'Financeiro' }));
    fireEvent.click(screen.getByRole('button', { name: 'Selecione a Classe' }));
    fireEvent.click(screen.getByRole('option', { name: '01.1 — Contratos' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nenhum (avulso)' }));
    fireEvent.click(screen.getByRole('option', { name: 'Processo 123' }));

    expect(screen.getByText('O documento usa a Classe do Dossiê.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Protocolar Documento' }));

    await waitFor(() => expect(mockMutate).toHaveBeenCalledTimes(1));
    const [payload] = mockMutate.mock.calls[0] as [Record<string, unknown>, unknown];
    expect(payload).toMatchObject({ dossieId: 'dossie-1', classeId: undefined });
  });
});
