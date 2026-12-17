import { render, screen } from '@testing-library/react';
import type { DocumentDto } from '@/types';
import { DocumentsTable } from './documents-table';

let mockIsRed = false;

jest.mock('@/hooks/use-modo-uso', () => ({
  useModoUso: () => ({ isRed: mockIsRed, isGed: !mockIsRed }),
}));

jest.mock('@/hooks/use-documents', () => ({
  useDownloadDocument: () => ({ mutate: jest.fn(), isPending: false }),
  useDeleteDocument: () => ({ mutate: jest.fn(), isPending: false }),
}));

jest.mock('@/hooks/use-explorer-params', () => ({
  useExplorerParams: () => ({ drillDossie: jest.fn() }),
}));

jest.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({ hasPermission: () => false }),
}));

jest.mock('@/components/documents/edit-document-classification-dialog', () => ({
  EditDocumentClassificationDialog: () => null,
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

function documento(overrides: Partial<DocumentDto> = {}): DocumentDto {
  return {
    id: 'doc-1',
    nome: 'Contrato',
    descricao: null,
    validade: null,
    nivelAcesso: 'RESTRITO',
    departamentoId: null,
    classeId: null,
    classe: null,
    dossieId: null,
    numeroProtocolo: '2026/000001',
    hashSha256: null,
    dataDocumento: '2026-01-01',
    origem: null,
    interessadoNome: null,
    interessadoDocumento: null,
    arquivoNome: 'contrato.pdf',
    arquivoMimeType: 'application/pdf',
    arquivoTamanho: 1024,
    isActive: true,
    destaque: false,
    exigeCadastro: false,
    acessoDepartamentoIds: [],
    acessoUsuarioIds: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function renderTable(doc: DocumentDto) {
  return render(
    <DocumentsTable
      documents={[doc]}
      isLoading={false}
      departamentoNomeById={() => 'Jurídico'}
      emptyTitle="Nenhum documento"
    />,
  );
}

describe('DocumentsTable', () => {
  beforeEach(() => {
    mockIsRed = false;
  });

  it('mostra a coluna Fase com o rótulo da Fase no modo GED', () => {
    renderTable(documento({ fase: 'PERMANENTE', faseDesde: '2026-01-01' }));

    expect(screen.getByRole('columnheader', { name: 'Fase' })).toBeInTheDocument();
    expect(screen.getByText('Permanente')).toBeInTheDocument();
  });

  it('rotula a Fase Intermediária', () => {
    renderTable(documento({ fase: 'INTERMEDIARIA', faseDesde: '2026-01-01' }));

    expect(screen.getByText('Intermediária')).toBeInTheDocument();
  });

  it('não mostra a coluna Fase no modo RED', () => {
    mockIsRed = true;
    renderTable(documento());

    expect(screen.queryByRole('columnheader', { name: 'Fase' })).not.toBeInTheDocument();
    expect(screen.getByText('Contrato')).toBeInTheDocument();
  });

  it('mostra a coluna Situação com Arquivado no modo RED', () => {
    mockIsRed = true;
    renderTable(documento({ situacao: 'ARQUIVADO' }));

    expect(screen.getByRole('columnheader', { name: 'Situação' })).toBeInTheDocument();
    expect(screen.getByText('Arquivado')).toBeInTheDocument();
  });

  it('não mostra a coluna Situação no modo GED', () => {
    renderTable(documento({ fase: 'CORRENTE', faseDesde: '2026-01-01' }));

    expect(screen.queryByRole('columnheader', { name: 'Situação' })).not.toBeInTheDocument();
  });
});
