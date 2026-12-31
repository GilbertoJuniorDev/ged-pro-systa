import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { PhysicalPersonDto } from '@/types';
import { apiClient } from '@/lib/api-client';
import { PessoaFisicaForm } from './pessoa-fisica-form';

jest.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { accessToken: 't' } } }) }));
jest.mock('@/lib/api-client', () => ({ apiClient: { post: jest.fn(), patch: jest.fn() } }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const api = jest.mocked(apiClient);
const ANA: PhysicalPersonDto = { id: 'pf-1', userId: 'u1', nome: 'Ana', sobrenome: 'Souza', cpf: '52998224725' };

function abrir(existingData?: PhysicalPersonDto): void {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PessoaFisicaForm userId="u1" existingData={existingData} />
    </QueryClientProvider>,
  );
}

const digitar = (campo: HTMLElement, value: string) => fireEvent.change(campo, { target: { value } });
const salvar = () => fireEvent.click(screen.getByRole('button', { name: /Atualizar|Criar perfil/ }));
const cpf = () => screen.getByLabelText(/CPF/);

/** O que foi enviado à API ao editar. */
async function enviado(): Promise<unknown> {
  await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
  return api.patch.mock.calls[0]?.[1];
}

beforeEach(() => {
  jest.clearAllMocks();
  api.post.mockResolvedValue(ANA);
  api.patch.mockResolvedValue(ANA);
});

describe('PessoaFisicaForm', () => {
  it('should ask only for nome, sobrenome and an optional CPF', async () => {
    abrir();
    const campos = screen.getAllByRole('textbox');
    expect(campos).toHaveLength(3);
    expect(screen.queryByText(/nascimento|sexo/i)).not.toBeInTheDocument();

    digitar(campos[0], 'Ana');
    digitar(campos[1], 'Souza');
    salvar();

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/users/u1/physical-person',
        { nome: 'Ana', sobrenome: 'Souza', cpf: null },
        expect.anything(),
      ),
    );
  });

  it('should edit a person without CPF', async () => {
    abrir({ ...ANA, cpf: null });
    expect(cpf()).toHaveValue('');

    digitar(screen.getByDisplayValue('Ana'), 'Aline');
    salvar();

    expect(await enviado()).toEqual({ nome: 'Aline', sobrenome: 'Souza' });
  });

  it('should add a CPF', async () => {
    abrir({ ...ANA, cpf: null });
    digitar(cpf(), '39053344705');
    expect(cpf()).toHaveValue('390.533.447-05');
    salvar();
    expect(await enviado()).toEqual({ nome: 'Ana', sobrenome: 'Souza', cpf: '39053344705' });
  });

  it('should remove the CPF when the field is cleared', async () => {
    abrir(ANA);
    digitar(cpf(), '');
    salvar();
    expect(await enviado()).toEqual({ nome: 'Ana', sobrenome: 'Souza', cpf: null });
  });

  it.each(['123', '12345678901'])('should refuse the invalid CPF %s', async (valor) => {
    abrir(ANA);
    digitar(cpf(), valor);
    salvar();
    expect(await screen.findByText('CPF inválido')).toBeInTheDocument();
    expect(api.patch).not.toHaveBeenCalled();
  });

  // O cadastro antigo só contava os dígitos: quem ficou com um CPF que não confere ainda se edita.
  it('should save the other fields of a person whose stored CPF is invalid', async () => {
    abrir({ ...ANA, cpf: '12345678901' });
    digitar(screen.getByDisplayValue('Ana'), 'Aline');
    salvar();
    expect(await enviado()).toEqual({ nome: 'Aline', sobrenome: 'Souza' });
  });
});
