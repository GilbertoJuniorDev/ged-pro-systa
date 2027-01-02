import { fireEvent, render, screen } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import type { PermissaoDoDepartamento } from '@ged/types';
import { UploadPageClient } from './upload-page-client';
import { comPerfil, perfilCom } from '../../../../../../test/perfil';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/components/documents/upload-document-form', () => ({
  UploadDocumentForm: ({ onLote }: { readonly onLote: (aberto: boolean) => void }) => (
    <form aria-label="Protocolo">
      <input aria-label="Nome" />
      <button type="button" onClick={() => onLote(true)}>Enviar vários</button>
    </form>
  ),
}));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };

const trabalharEm = (departamentoAtivo: typeof FIN) =>
  (useSession as jest.Mock).mockReturnValue({ data: { user: { departamentoAtivo } } });

function abrir(permissoes: readonly PermissaoDoDepartamento[]) {
  trabalharEm(FIN);
  return render(<UploadPageClient />, comPerfil(perfilCom([{ ...FIN, permissoes }, { ...RH, permissoes: ['VISUALIZAR'] }])));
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

  it('should keep what was typed while another tab works where the person cannot register documents', () => {
    const { rerender } = abrir(['PROTOCOLAR']);
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Contrato' } });

    trabalharEm(RH);
    rerender(<UploadPageClient />);
    expect(screen.getByText('Você não tem permissão para protocolar documentos.')).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument(); // nem se vê, nem se envia

    trabalharEm(FIN);
    rerender(<UploadPageClient />);
    expect(screen.getByLabelText('Nome')).toHaveValue('Contrato');
    expect(screen.getByRole('form', { name: 'Protocolo' })).toBeVisible();
  });

  it('should keep the result of several documents in sight where the person cannot register documents', () => {
    const { rerender } = abrir(['PROTOCOLAR']);
    fireEvent.click(screen.getByRole('button', { name: 'Enviar vários' }));

    trabalharEm(RH);
    rerender(<UploadPageClient />);
    expect(screen.getByRole('form', { name: 'Protocolo' })).toBeVisible();
    expect(screen.queryByText(/não tem permissão/)).not.toBeInTheDocument();
  });

  it('should say why, in place of the form, when the person cannot register documents', () => {
    abrir(['EDITAR_DOCUMENTOS']);

    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByText('Você não tem permissão para protocolar documentos.')).toBeInTheDocument();
  });
});
