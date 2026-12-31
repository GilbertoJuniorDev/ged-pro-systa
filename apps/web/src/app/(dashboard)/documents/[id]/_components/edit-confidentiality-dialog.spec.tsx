import type { ReactElement } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { DocumentDto } from '@/types';
import { useUpdateDocument } from '@/hooks/use-documents';
import { comPerfil, perfilCom } from '../../../../../../test/perfil';
import { EditConfidentialityDialog } from './edit-confidentiality-dialog';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn().mockReturnValue({
    data: { user: { id: 'user-1', accessToken: 'test-token', departamentoAtivo: { id: '11111111-1111-4111-8111-111111111111' } } },
    status: 'authenticated',
  }),
}));

jest.mock('@/hooks/use-documents', () => ({
  useUpdateDocument: jest.fn(),
  useOpcoesDeAcesso: () => ({
    data: {
      departamentos: [
        { id: '11111111-1111-4111-8111-111111111111', nome: 'Financeiro' },
        { id: '22222222-2222-4222-8222-222222222222', nome: 'Jurídico' },
      ],
      pessoas: [
        { id: 'user-1', nome: 'Ana Souza', email: 'ana@test.com' },
        { id: '44444444-4444-4444-8444-444444444444', nome: 'Bruno Lima', email: 'bruno@test.com' },
      ],
      abremSigilosos: [],
    },
  }),
}));

const mockMutate = jest.fn();
const renderizar = (janela: ReactElement) =>
  render(janela, comPerfil(perfilCom([{ id: DEPARTAMENTO_ID, nome: 'Financeiro' }])));

const DOC_ID = '99999999-9999-4999-8999-999999999999';
const DEPARTAMENTO_ID = '11111111-1111-4111-8111-111111111111';
const DEPARTAMENTO_EXTRA_ID = '22222222-2222-4222-8222-222222222222';
const CLASSE_ID = '55555555-5555-4555-8555-555555555555';

function baseDocument(overrides?: Partial<DocumentDto>): DocumentDto {
  return {
    id: DOC_ID,
    nome: 'Contrato de Prestação de Serviços',
    descricao: null,
    validade: null,
    vencido: false,
    nivelAcesso: 'RESTRITO',
    departamentoId: DEPARTAMENTO_ID,
    classeId: CLASSE_ID,
    classe: { id: CLASSE_ID, codigo: '01.1', nome: 'Contratos' },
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
    faseDesde: '2026-01-01T00:00:00.000Z',
    arquivoNome: 'contrato.pdf',
    arquivoMimeType: 'application/pdf',
    arquivoTamanho: 1024,
    isActive: true,
    vencimentoCorrente: '2027-01-01T00:00:00.000Z',
    vencimentoIntermediario: null,
    aptoTransferencia: false,
    aguardandoDestinacao: false,
    destaque: false,
    exigeCadastro: false,
    acoes: ['GERENCIAR_NIVEL_ACESSO'],
    departamentosAdicionais: [{ departamentoId: DEPARTAMENTO_EXTRA_ID, nome: 'Jurídico', tipo: 'EDICAO' }],
    acessoUsuarioIds: [],
    exclusaoPendente: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('EditConfidentialityDialog', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useUpdateDocument as jest.Mock).mockReturnValue({
      mutate: mockMutate,
      isPending: false,
    });
  });

  it('renders as a modal dialog pre-filled with the document current confidentiality state', () => {
    renderizar(<EditConfidentialityDialog document={baseDocument()} onClose={jest.fn()} />);

    // Ser modal (fundo inerte) é da janela base, provado em test/e2e/janelas.e2e.spec.ts.
    expect(screen.getByRole('dialog', { name: 'Alterar nível de acesso' })).toHaveAttribute('open');
    expect(screen.getByText('"Contrato de Prestação de Serviços"')).toBeInTheDocument();

    // Nível pré-selecionado: Restrito.
    expect(screen.getByRole('button', { name: 'Restrito' })).toBeInTheDocument();
    expect(screen.getByText('Departamentos adicionais com acesso')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Departamentos adicionais com acesso' })).toHaveTextContent('Jurídico');
    expect(screen.getByRole('radio', { name: 'Edição' })).toBeChecked();
  });

  it('submits the edited payload via useUpdateDocument().mutate and closes the dialog on success', async () => {
    const onClose = jest.fn();
    mockMutate.mockImplementation((_vars, opts: { onSuccess?: () => void } | undefined) => {
      opts?.onSuccess?.();
    });

    renderizar(<EditConfidentialityDialog document={baseDocument()} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith(
        {
          id: DOC_ID,
          payload: {
            nivelAcesso: 'RESTRITO',
            departamentosAdicionais: [{ departamentoId: DEPARTAMENTO_EXTRA_ID, tipo: 'EDICAO' }],
            accessUserIds: [],
            exigeCadastro: false,
            destaque: false,
          },
        },
        expect.objectContaining({ onSuccess: expect.any(Function) }),
      );
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose without mutating when Cancelar is clicked', () => {
    const onClose = jest.fn();
    renderizar(<EditConfidentialityDialog document={baseDocument()} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('calls onClose without mutating when the close (X) button is clicked', () => {
    const onClose = jest.fn();
    renderizar(<EditConfidentialityDialog document={baseDocument()} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockMutate).not.toHaveBeenCalled();
  });
});
