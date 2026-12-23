import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ClasseDto, DocumentDto } from '@/types';
import { EditDocumentClassificationDialog } from './edit-document-classification-dialog';
import { useUpdateDocument } from '../../hooks/use-documents';
import { useClasses } from '../../hooks/use-classes';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('../../hooks/use-documents', () => ({ useUpdateDocument: jest.fn() }));
jest.mock('../../hooks/use-classes', () => ({ useClasses: jest.fn() }));
jest.mock('../../hooks/use-dossies', () => ({
  useDossieOptions: jest.fn().mockReturnValue({ data: [{ id: 'dossie-1', nome: 'Processo 123' }] }),
}));
jest.mock('../../hooks/use-departments', () => ({
  useDepartments: jest.fn().mockReturnValue({
    data: [
      { id: 'dept-fin', nome: 'Financeiro' },
      { id: 'dept-rh', nome: 'RH' },
    ],
  }),
}));

const { useSession } = jest.requireMock('next-auth/react') as { useSession: jest.Mock };

function classe(id: string, codigo: string, nome: string, departamentoIds: string[] = []): ClasseDto {
  return {
    id,
    codigo,
    nome,
    descricao: null,
    isActive: true,
    classeMaeId: null,
    departamentoIds,
    folha: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function documento(overrides: Partial<DocumentDto> = {}): DocumentDto {
  return {
    id: 'doc-1',
    nome: 'Contrato',
    descricao: null,
    validade: null,
    vencido: false,
    nivelAcesso: 'RESTRITO',
    departamentoId: 'dept-fin',
    classeId: null,
    classe: null,
    temporalidadeId: null,
    temporalidadeVersao: null,
    dossieId: null,
    numeroProtocolo: '2026/000001',
    hashSha256: null,
    dataDocumento: '2026-01-01',
    origem: 'NATO_DIGITAL',
    tipoDocumentalId: null,
    tipoDocumental: null,
    interessadoNome: null,
    interessadoDocumento: null,
    fase: 'CORRENTE',
    faseDesde: '2026-01-01',
    arquivoNome: 'contrato.pdf',
    arquivoMimeType: 'application/pdf',
    arquivoTamanho: 10,
    isActive: true,
    vencimentoCorrente: null,
    vencimentoIntermediario: null,
    aptoTransferencia: false,
    aguardandoDestinacao: false,
    destaque: false,
    exigeCadastro: false,
    acessoDepartamentoIds: [],
    acessoUsuarioIds: [],
    exclusaoPendente: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const mutate = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  (useUpdateDocument as jest.Mock).mockReturnValue({ mutate, isPending: false });
  (useClasses as jest.Mock).mockReturnValue({
    data: [
      classe('contratos', '01.1', 'Contratos', ['dept-fin']),
      classe('admissoes', '01.2', 'Admissões', ['dept-rh']),
    ],
  });
  useSession.mockReturnValue({
    data: { user: { role: 'ADMIN', accessToken: 't', selectedDepartmentId: 'dept-rh', departamentos: [{ id: 'dept-rh', nome: 'RH' }] } },
    status: 'authenticated',
  });
});

describe('EditDocumentClassificationDialog', () => {
  it('classifica o documento avulso numa Classe folha do seu departamento', async () => {
    render(<EditDocumentClassificationDialog document={documento()} onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Classe' }));
    expect(screen.queryByRole('option', { name: '01.2 — Admissões' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: '01.1 — Contratos' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'doc-1', payload: { classeId: 'contratos' } });
  });

  it('documento sem departamento: vai para o Departamento ativo junto com a Classe', async () => {
    render(
      <EditDocumentClassificationDialog document={documento({ departamentoId: null })} onClose={jest.fn()} />,
    );

    expect(screen.getByText('RH')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Classe' }));
    fireEvent.click(screen.getByRole('option', { name: '01.2 — Admissões' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toEqual({
      id: 'doc-1',
      payload: { departamentoId: 'dept-rh', classeId: 'admissoes' },
    });
  });

  it('ao mover para um Dossiê, o documento passa a usar a Classe do Dossiê (sem classeId)', async () => {
    render(<EditDocumentClassificationDialog document={documento()} onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Nenhum (avulso)' }));
    fireEvent.click(screen.getByRole('option', { name: 'Processo 123' }));
    expect(screen.getByText('O documento usa a Classe do Dossiê.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'doc-1', payload: { dossieId: 'dossie-1' } });
  });

  it('sem a permissão de classificar, a Classe fica travada e explica o motivo', () => {
    useSession.mockReturnValue({
      data: { user: { role: 'EDITOR', permissoes: ['DOCUMENTS_EDIT'], accessToken: 't', departamentos: [] } },
      status: 'authenticated',
    });
    render(<EditDocumentClassificationDialog document={documento()} onClose={jest.fn()} />);

    expect(screen.getByRole('button', { name: /^(Classe|Categoria)$/ })).toBeDisabled();
    expect(screen.getByText(/Só quem pode classificar documentos muda a/)).toBeInTheDocument();
  });

  it.each(['INTERMEDIARIA', 'PERMANENTE'] as const)(
    'no GED, na Fase %s, avisa antes o que a API recusa, sem travar o que ainda vale',
    (fase) => {
      render(<EditDocumentClassificationDialog document={documento({ fase })} onClose={jest.fn()} />);

      expect(screen.getByText(/fora da Fase Corrente.*mantenha a Temporalidade/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Classe' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Nenhum (avulso)' })).toBeEnabled();
    },
  );

  it.each([
    ['na Fase Corrente', 'CORRENTE', 'GED'],
    ['no RED, que não tem Fase', 'INTERMEDIARIA', 'RED'],
  ] as const)('%s, não avisa nada', (_caso, fase, modoUso) => {
    useSession.mockReturnValue({
      data: { user: { role: 'ADMIN', accessToken: 't', modoUso, departamentos: [] } },
      status: 'authenticated',
    });
    render(<EditDocumentClassificationDialog document={documento({ fase })} onClose={jest.fn()} />);

    expect(screen.queryByText(/Fase Corrente/)).not.toBeInTheDocument();
  });
});
