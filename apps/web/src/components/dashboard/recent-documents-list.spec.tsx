import { render, screen } from '@testing-library/react';
import type { DocumentDto } from '@/types';
import { RecentDocumentsList } from './recent-documents-list';

const documento = {
  id: 'doc-1',
  nome: 'Contrato 01',
  nivelAcesso: 'RESTRITO',
  createdAt: '2026-12-10T15:00:00.000Z',
} as const;

const lista = (campos: Pick<DocumentDto, 'protocoladoPor'>) =>
  render(
    <RecentDocumentsList documents={[{ ...documento, ...campos }]} isLoading={false} isError={false} />,
  );

describe('RecentDocumentsList', () => {
  it('diz quem protocolou e quando, e abre o Detalhe', () => {
    lista({ protocoladoPor: 'Ana Souza' });

    expect(screen.getByText('Protocolado por Ana Souza em 10/12/2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Contrato 01/ })).toHaveAttribute('href', '/documents/doc-1');
  });

  it('trata o usuário removido', () => {
    lista({ protocoladoPor: null });

    expect(
      screen.getByText('Protocolado por usuário removido ou não registrado em 10/12/2026'),
    ).toBeInTheDocument();
  });
});
