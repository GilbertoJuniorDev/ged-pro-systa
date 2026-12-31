import { fireEvent, screen, waitFor } from '@testing-library/react';
import { apiClient } from '@/lib/api-client';
import { abrirTela } from '../../../test/gestao-documental';
import { EnviarParaAvaliacaoDialog } from './enviar-para-avaliacao-dialog';

jest.mock('next-auth/react', () => ({
  useSession: () => jest.requireActual<{ SESSAO: unknown }>('../../../test/gestao-documental').SESSAO,
}));
jest.mock('@/lib/api-client', () => ({ apiClient: { post: jest.fn() } }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const post = jest.mocked(apiClient.post);

it('should send the document with the reason, and stay open with it if that fails', async () => {
  post.mockRejectedValueOnce(new Error('Falha simulada')).mockResolvedValueOnce({});
  const onClose = jest.fn();
  abrirTela(<EnviarParaAvaliacaoDialog documento={{ id: 'doc-1', nome: 'Alvará' }} onClose={onClose} />);
  expect(screen.getByRole('dialog', { name: 'Enviar para avaliação?' })).toHaveAccessibleDescription(/"Alvará".*não antecipa a Eliminação/);

  const enviar = screen.getByRole('button', { name: 'Enviar para avaliação' });
  const motivo = screen.getByRole('textbox', { name: 'Motivo' });
  fireEvent.change(motivo, { target: { value: '  ' } });
  expect(enviar).toBeDisabled();
  fireEvent.change(motivo, { target: { value: ' Não será renovado ' } });
  fireEvent.click(enviar);
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(enviar).toBeEnabled());
  expect(motivo).toHaveValue(' Não será renovado ');
  expect(onClose).not.toHaveBeenCalled();

  fireEvent.click(enviar);
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(post).toHaveBeenLastCalledWith('/avaliacao/envios', { documentId: 'doc-1', motivo: 'Não será renovado' }, { token: 't' });
});
