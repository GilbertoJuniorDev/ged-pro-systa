import { render, screen } from '@testing-library/react';
import type { DocumentDto } from '@/types';
import { RecentDocumentsList } from './recent-documents-list';

const documento = {
  id: 'doc-1',
  nome: 'Contrato 01',
  nivelAcesso: 'RESTRITO',
  createdAt: '2026-12-10T15:00:00.000Z',
} as const;

const lista = (campos: Pick<DocumentDto, 'protocoladoPor' | 'compartilhadoPor'>, abreDetalhe = true) =>
  render(
    <RecentDocumentsList
      documents={[{ ...documento, ...campos }]}
      isLoading={false}
      isError={false}
      abreDetalhe={abreDetalhe}
    />,
  );

describe('RecentDocumentsList', () => {
  it('diz quem protocolou e quando, e abre o Detalhe', () => {
    lista({ protocoladoPor: 'Ana Souza' });

    expect(screen.getByText('Protocolado por Ana Souza em 10/12/2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Contrato 01/ })).toHaveAttribute('href', '/documents/doc-1');
  });

  it('should show the document without a link when the person cannot open the Detalhe', () => {
    lista({ protocoladoPor: 'Ana Souza' }, false);

    expect(screen.getByText('Contrato 01')).toBeInTheDocument();
    expect(screen.getByText('Protocolado por Ana Souza em 10/12/2026')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('diz quem compartilhou o Documento', () => {
    lista({ protocoladoPor: 'Ana Souza', compartilhadoPor: 'Recursos Humanos' });

    expect(screen.getByRole('link', { name: /Contrato 01.*Compartilhado por Recursos Humanos/ })).toBeInTheDocument();
  });

  it('trata o usuário removido', () => {
    lista({ protocoladoPor: null });

    expect(
      screen.getByText('Protocolado por usuário removido ou não registrado em 10/12/2026'),
    ).toBeInTheDocument();
  });
});
