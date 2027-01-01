import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { DocumentDto } from '@/types';
import { apiClient } from '@/lib/api-client';
import { abrirTela } from '../../../test/gestao-documental';
import { TransferirDialog } from './transferir-dialog';

jest.mock('next-auth/react', () => ({
  useSession: () => jest.requireActual<{ SESSAO: unknown }>('../../../test/gestao-documental').SESSAO,
}));
jest.mock('@/lib/api-client', () => ({ apiClient: { patch: jest.fn() } }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const patch = jest.mocked(apiClient.patch);
const documento = (aptoTransferencia: boolean) =>
  ({ id: 'doc-1', nome: 'Contrato', classe: null, vencimentoCorrente: '2030-01-01', aptoTransferencia }) as unknown as DocumentDto;
const confirmar = () => screen.getByRole('button', { name: 'Transferir' });

beforeEach(() => {
  jest.clearAllMocks();
  patch.mockResolvedValue({});
});

it('should transfer an apt document without asking for a justificativa', async () => {
  const onClose = jest.fn();
  abrirTela(<TransferirDialog documento={documento(true)} onClose={onClose} />);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  fireEvent.click(confirmar());

  await waitFor(() => expect(patch).toHaveBeenCalledWith('/documents/doc-1/transferir', undefined, { token: 't' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});

it('should require a justificativa before the deadline, and send it', async () => {
  abrirTela(<TransferirDialog documento={documento(false)} onClose={jest.fn()} />);
  expect(confirmar()).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox', { name: 'Justificativa' }), { target: { value: ' Mudança de sala ' } });
  fireEvent.click(confirmar());

  await waitFor(() =>
    expect(patch).toHaveBeenCalledWith('/documents/doc-1/transferir', { justificativa: 'Mudança de sala' }, { token: 't' }),
  );
});
