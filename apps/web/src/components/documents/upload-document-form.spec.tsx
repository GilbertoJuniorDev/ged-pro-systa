import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useRouter } from 'next/navigation';
import { UploadDocumentForm } from './upload-document-form';
import { useUploadDocument } from '../../hooks/use-documents';
import { useDepartments } from '../../hooks/use-departments';
import { useClasses } from '../../hooks/use-classes';
import { useDossieOptions } from '../../hooks/use-dossies';
import { useTiposDocumentais } from '../../hooks/use-tipos-documentais';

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

jest.mock('../../hooks/use-tipos-documentais', () => ({
  useTiposDocumentais: jest.fn(),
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

function tipoDocumental(id: string, nome: string, isActive = true) {
  return {
    id,
    nome,
    descricao: null,
    isActive,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const TIPOS_DOCUMENTAIS = [
  tipoDocumental('tipo-contrato', 'Contrato'),
  tipoDocumental('tipo-memorando', 'Memorando', false),
  tipoDocumental('tipo-oficio', 'Ofício'),
];

const mockPush = jest.fn();
const mockMutate = jest.fn();

// Padrão RED (Classe opcional); a obrigatoriedade da Classe no GED tem testes próprios.
function setup({
  role = 'VIEWER',
  selectedDepartmentId,
  modoUso = 'RED',
}: { role?: string; selectedDepartmentId?: string; modoUso?: 'RED' | 'GED' } = {}) {
  (useRouter as jest.Mock).mockReturnValue({ push: mockPush });
  (useUploadDocument as jest.Mock).mockReturnValue({ mutate: mockMutate, isPending: false });
  (useDepartments as jest.Mock).mockReturnValue({
    data: [{ id: 'dept-1', nome: 'Financeiro' }],
  });
  (useClasses as jest.Mock).mockReturnValue({ data: PLANO });
  (useTiposDocumentais as jest.Mock).mockReturnValue({ data: TIPOS_DOCUMENTAIS });
  (useDossieOptions as jest.Mock).mockReturnValue({
    data: [{ id: 'dossie-1', nome: 'Processo 123' }],
  });
  useSession.mockReturnValue({
    data: {
      user: {
        role,
        accessToken: 'test-token',
        selectedDepartmentId,
        modoUso,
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

function escolherOrigem(label: 'Nato-digital' | 'Digitalizado') {
  fireEvent.click(screen.getByRole('button', { name: 'Selecione a origem' }));
  fireEvent.click(screen.getByRole('option', { name: label }));
}

function escolherTipoDocumental(label: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Selecione o Tipo documental' }));
  fireEvent.click(screen.getByRole('option', { name: label }));
}

// Campos obrigatórios do Protocolar além do arquivo.
function preencherObrigatorios(origem: 'Nato-digital' | 'Digitalizado' = 'Nato-digital') {
  escolherTipoDocumental('Ofício');
  escolherOrigem(origem);
}

function hojeLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

describe('UploadDocumentForm', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('submits with only the file, the Tipo documental and the origem when no other field is filled (upload só repositório)', async () => {
    setup();
    const { container } = render(<UploadDocumentForm />);
    const file = attachFile(container);
    preencherObrigatorios('Nato-digital');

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
      dataDocumento: hojeLocal(),
      origem: 'NATO_DIGITAL',
      tipoDocumentalId: 'tipo-oficio',
      interessadoNome: undefined,
      interessadoDocumento: undefined,
    });
  });

  it('exige o Tipo documental', async () => {
    setup();
    const { container } = render(<UploadDocumentForm />);
    attachFile(container);
    escolherOrigem('Nato-digital');

    fireEvent.click(screen.getByRole('button', { name: 'Protocolar Documento' }));

    expect(await screen.findByText('Selecione o Tipo documental')).toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('oferece só os Tipos documentais ativos', () => {
    setup();
    render(<UploadDocumentForm />);

    fireEvent.click(screen.getByRole('button', { name: 'Selecione o Tipo documental' }));

    expect(screen.getByRole('option', { name: 'Contrato' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Ofício' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Memorando' })).not.toBeInTheDocument();
  });

  it('exige a origem do documento', async () => {
    setup();
    const { container } = render(<UploadDocumentForm />);
    attachFile(container);
    escolherTipoDocumental('Ofício');

    fireEvent.click(screen.getByRole('button', { name: 'Protocolar Documento' }));

    expect(await screen.findByText('Selecione a origem')).toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('envia o Interessado com o CPF/CNPJ só com dígitos', async () => {
    setup();
    const { container } = render(<UploadDocumentForm />);
    attachFile(container);
    preencherObrigatorios('Digitalizado');
    fireEvent.change(screen.getByLabelText('Interessado'), { target: { value: 'Maria da Silva' } });
    fireEvent.change(screen.getByLabelText('CPF/CNPJ do Interessado'), {
      target: { value: '529.982.247-25' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Protocolar Documento' }));

    await waitFor(() => expect(mockMutate).toHaveBeenCalledTimes(1));
    const [payload] = mockMutate.mock.calls[0] as [Record<string, unknown>, unknown];
    expect(payload).toMatchObject({
      origem: 'DIGITALIZADO',
      interessadoNome: 'Maria da Silva',
      interessadoDocumento: '52998224725',
    });
  });

  it.each([
    ['inválido', 'Maria', '123.456.789-00', 'CPF/CNPJ inválido'],
    ['sem o nome do Interessado', '', '529.982.247-25', 'Informe o nome do Interessado'],
  ])('recusa CPF/CNPJ %s', async (_caso, nome, documento, mensagem) => {
    setup();
    const { container } = render(<UploadDocumentForm />);
    attachFile(container);
    preencherObrigatorios('Digitalizado');
    fireEvent.change(screen.getByLabelText('Interessado'), { target: { value: nome } });
    fireEvent.change(screen.getByLabelText('CPF/CNPJ do Interessado'), { target: { value: documento } });

    fireEvent.click(screen.getByRole('button', { name: 'Protocolar Documento' }));

    expect(await screen.findByText(mensagem)).toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();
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
    preencherObrigatorios('Nato-digital');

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
    preencherObrigatorios('Nato-digital');

    expect(screen.getByText('O documento usa a Classe do Dossiê.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Protocolar Documento' }));

    await waitFor(() => expect(mockMutate).toHaveBeenCalledTimes(1));
    const [payload] = mockMutate.mock.calls[0] as [Record<string, unknown>, unknown];
    expect(payload).toMatchObject({ dossieId: 'dossie-1', classeId: undefined });
  });

  describe('modo GED', () => {
    it('recusa documento avulso sem Classe', async () => {
      setup({ role: 'ADMIN', modoUso: 'GED' });
      const { container } = render(<UploadDocumentForm />);
      attachFile(container);
      fireEvent.click(screen.getByRole('button', { name: 'Selecione o departamento' }));
      fireEvent.click(screen.getByRole('option', { name: 'Financeiro' }));
      preencherObrigatorios('Nato-digital');

      fireEvent.click(screen.getByRole('button', { name: 'Protocolar Documento' }));

      expect(
        await screen.findByText('No modo GED, o documento avulso precisa de uma Classe'),
      ).toBeInTheDocument();
      expect(mockMutate).not.toHaveBeenCalled();
    });

    it('não oferece o Protocolo "apenas repositório", sem departamento', () => {
      setup({ role: 'ADMIN', modoUso: 'GED' });
      render(<UploadDocumentForm />);

      fireEvent.click(screen.getByRole('button', { name: 'Selecione o departamento' }));
      expect(
        screen.queryByRole('option', { name: 'Nenhum (apenas repositório)' }),
      ).not.toBeInTheDocument();
    });

    it('aceita documento em Dossiê sem Classe própria', async () => {
      setup({ role: 'ADMIN', modoUso: 'GED' });
      const { container } = render(<UploadDocumentForm />);
      attachFile(container);
      fireEvent.click(screen.getByRole('button', { name: 'Selecione o departamento' }));
      fireEvent.click(screen.getByRole('option', { name: 'Financeiro' }));
      fireEvent.click(screen.getByRole('button', { name: 'Nenhum (avulso)' }));
      fireEvent.click(screen.getByRole('option', { name: 'Processo 123' }));
      preencherObrigatorios('Nato-digital');

      fireEvent.click(screen.getByRole('button', { name: 'Protocolar Documento' }));

      await waitFor(() => expect(mockMutate).toHaveBeenCalledTimes(1));
      const [payload] = mockMutate.mock.calls[0] as [Record<string, unknown>, unknown];
      expect(payload).toMatchObject({ dossieId: 'dossie-1', classeId: undefined });
    });
  });
});
