import { render, screen } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { UploadPageClient } from './upload-page-client';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/components/documents/upload-document-form', () => ({
  UploadDocumentForm: () => <form aria-label="Protocolo" />,
}));

describe('UploadPageClient', () => {
  it.each([
    ['who can register documents', { role: 'VIEWER', permissoes: ['DOCUMENTS_CREATE'] }],
    ['an administrator', { role: 'ADMIN' }],
  ])('should show the form when the person is %s', (_case, user) => {
    (useSession as jest.Mock).mockReturnValue({ data: { user } });
    render(<UploadPageClient />);

    expect(screen.getByRole('form', { name: 'Protocolo' })).toBeInTheDocument();
  });

  it('should keep the form when the session could not be read again', () => {
    const comSessao = { data: { user: { role: 'VIEWER', permissoes: ['DOCUMENTS_CREATE'] } } };
    (useSession as jest.Mock).mockReturnValue(comSessao);
    const { rerender } = render(<UploadPageClient />);
    const formulario = screen.getByRole('form', { name: 'Protocolo' });

    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    rerender(<UploadPageClient />);

    expect(screen.getByRole('form', { name: 'Protocolo' })).toBe(formulario);
    expect(screen.queryByText(/não tem permissão/)).not.toBeInTheDocument();
  });

  it('should say why, in place of the form, when the person cannot register documents', () => {
    (useSession as jest.Mock).mockReturnValue({ data: { user: { role: 'VIEWER', permissoes: ['DOCUMENTS_EDIT'] } } });
    render(<UploadPageClient />);

    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByText('Você não tem permissão para protocolar documentos.')).toBeInTheDocument();
  });
});
