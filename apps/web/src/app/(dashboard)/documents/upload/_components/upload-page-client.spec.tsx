import { render, screen } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import type { PermissaoDoDepartamento } from '@ged/types';
import { UploadPageClient } from './upload-page-client';
import { comPerfil, perfilCom } from '../../../../../../test/perfil';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/components/documents/upload-document-form', () => ({
  UploadDocumentForm: () => <form aria-label="Protocolo" />,
}));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };

function abrir(permissoes: readonly PermissaoDoDepartamento[]) {
  (useSession as jest.Mock).mockReturnValue({ data: { user: { role: 'VIEWER', departamentoAtivo: FIN } } });
  return render(<UploadPageClient />, comPerfil(perfilCom([{ ...FIN, permissoes }])));
}

describe('UploadPageClient', () => {
  it('should show the form when the person can register documents in the departamento', () => {
    abrir(['PROTOCOLAR']);

    expect(screen.getByRole('form', { name: 'Protocolo' })).toBeInTheDocument();
  });

  it('should keep the form when the session could not be read again', () => {
    const { rerender } = abrir(['PROTOCOLAR']);
    const formulario = screen.getByRole('form', { name: 'Protocolo' });

    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    rerender(<UploadPageClient />);

    expect(screen.getByRole('form', { name: 'Protocolo' })).toBe(formulario);
    expect(screen.queryByText(/não tem permissão/)).not.toBeInTheDocument();
  });

  it('should say why, in place of the form, when the person cannot register documents', () => {
    abrir(['EDITAR_DOCUMENTOS']);

    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByText('Você não tem permissão para protocolar documentos.')).toBeInTheDocument();
  });
});
