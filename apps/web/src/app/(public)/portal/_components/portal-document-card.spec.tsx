import { render, screen } from '@testing-library/react';
import type { PublicDocumentDto } from '@/types';
import { PortalDocumentCard } from './portal-document-card';

function makeDocument(overrides: Partial<PublicDocumentDto> = {}): PublicDocumentDto {
  return {
    id: 'doc-1',
    nome: 'Edital de licitação',
    descricao: null,
    arquivoNome: 'edital.pdf',
    arquivoMimeType: 'application/pdf',
    arquivoTamanho: 2048,
    classe: { id: 'classe-1', codigo: '01.01', nome: 'Contratos' },
    destaque: false,
    exigeCadastro: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('PortalDocumentCard', () => {
  it('mostra o código da Classe do documento', () => {
    render(<PortalDocumentCard document={makeDocument()} onDownload={jest.fn()} />);

    expect(screen.getByText('01.01')).toHaveAttribute('title', 'Contratos');
  });

  it('não mostra Classe quando o documento não é classificado', () => {
    render(<PortalDocumentCard document={makeDocument({ classe: null })} onDownload={jest.fn()} />);

    expect(screen.queryByText('01.01')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Edital de licitação' })).toBeInTheDocument();
  });
});
