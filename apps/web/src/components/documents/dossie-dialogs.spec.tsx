import { ACOES_NO_DOSSIE } from '@ged/types';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ClasseDto, DossieDto } from '@/types';
import { CreateDossieDialog } from './create-dossie-dialog';
import { EditDossieDialog } from './edit-dossie-dialog';
import { useCreateDossie, useUpdateDossie } from '../../hooks/use-dossies';
import { useClasses } from '../../hooks/use-classes';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('../../hooks/use-dossies', () => ({
  useCreateDossie: jest.fn(),
  useUpdateDossie: jest.fn(),
}));
jest.mock('../../hooks/use-classes', () => ({
  useClasses: jest.fn(),
  useTemporalidadesVigentes: () => ({ data: [] }),
}));
jest.mock('../../hooks/use-arquivos', () => ({
  useArquivos: jest.fn().mockReturnValue({ data: { data: [] } }),
  useArquivo: () => ({}),
}));
jest.mock('../../hooks/use-departments', () => ({
  useAllDepartments: jest.fn().mockReturnValue({ data: [{ id: '11111111-1111-4111-8111-111111111111', nome: 'Financeiro' }] }),
}));

const DEPT_FIN = '11111111-1111-4111-8111-111111111111';
const CONTRATOS = '22222222-2222-4222-8222-222222222222';
const ATAS = '33333333-3333-4333-8333-333333333333';

const { useSession } = jest.requireMock('next-auth/react') as { useSession: jest.Mock };

function classe(id: string, codigo: string, nome: string, extra: Partial<ClasseDto> = {}): ClasseDto {
  return {
    id,
    codigo,
    nome,
    descricao: null,
    isActive: true,
    classeMaeId: null,
    departamentoIds: [],
    folha: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...extra,
  };
}

const PLANO = [
  classe('mae', '01', 'Administração', { folha: false }),
  classe(CONTRATOS, '01.1', 'Contratos', { departamentoIds: [DEPT_FIN] }),
  classe('admissoes', '01.2', 'Admissões', { departamentoIds: ['dept-rh'] }),
  classe(ATAS, '01.3', 'Atas'),
];

const mutate = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  (useCreateDossie as jest.Mock).mockReturnValue({ mutate, isPending: false });
  (useUpdateDossie as jest.Mock).mockReturnValue({ mutate, isPending: false });
  (useClasses as jest.Mock).mockReturnValue({ data: PLANO });
  useSession.mockReturnValue({
    data: {
      user: {
        accessToken: 't',
        departamentoAtivo: { id: DEPT_FIN, nome: 'Financeiro' },
        // RED: Classe opcional; a obrigatoriedade no GED tem teste próprio.
        modoUso: 'RED',
      },
    },
    status: 'authenticated',
  });
});

describe('CreateDossieDialog', () => {
  it('cria o Dossiê na Classe folha escolhida, oferecendo só as permitidas ao departamento', async () => {
    render(<CreateDossieDialog onClose={jest.fn()} />);

    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Contrato 42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Categoria (opcional)' }));
    expect(screen.queryByRole('option', { name: '01 — Administração' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '01.2 — Admissões' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: '01.3 — Atas' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: '01.1 — Contratos' }));

    fireEvent.click(screen.getByRole('button', { name: 'Criar Dossiê' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toMatchObject({
      nome: 'Contrato 42',
      departamentoId: DEPT_FIN,
      classeId: CONTRATOS,
    });
  });

  it('envia o Interessado, com o CPF/CNPJ só com dígitos', async () => {
    render(<CreateDossieDialog onClose={jest.fn()} />);
    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Processo 123' } });
    fireEvent.change(screen.getByLabelText('Interessado'), { target: { value: 'Maria da Silva' } });
    fireEvent.change(screen.getByLabelText('CPF/CNPJ do Interessado'), {
      target: { value: '52998224725' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Criar Dossiê' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toMatchObject({
      interessadoNome: 'Maria da Silva',
      interessadoDocumento: '52998224725',
    });
  });

  it('recusa CPF/CNPJ do Interessado sem o nome', async () => {
    render(<CreateDossieDialog onClose={jest.fn()} />);
    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Processo 123' } });
    fireEvent.change(screen.getByLabelText('CPF/CNPJ do Interessado'), {
      target: { value: '52998224725' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Criar Dossiê' }));

    expect(await screen.findByText('Informe o nome do Interessado')).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });

  it('no modo GED, recusa Dossiê sem Classe', async () => {
    const sessao = useSession() as { data: { user: Record<string, unknown> } };
    useSession.mockReturnValue({
      data: { user: { ...sessao.data.user, modoUso: 'GED' } },
      status: 'authenticated',
    });
    render(<CreateDossieDialog onClose={jest.fn()} />);
    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Processo 123' } });

    fireEvent.click(screen.getByRole('button', { name: 'Criar Dossiê' }));

    expect(
      await screen.findByText('No modo GED, o Dossiê precisa de uma Classe'),
    ).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });
});

describe('EditDossieDialog', () => {
  const dossie: DossieDto = {
    id: 'dossie-1',
    nome: 'Contrato 42',
    descricao: null,
    status: 'ABERTO',
    dataAbertura: '2026-01-01',
    dataEncerramento: null,
    departamentoId: DEPT_FIN,
    arquivoId: null,
    nivelAcesso: 'RESTRITO',
    interessadoNome: null,
    interessadoDocumento: null,
    classeId: CONTRATOS,
    temporalidadeId: null,
    documentsCount: 0,
    acoes: ACOES_NO_DOSSIE,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  it('mostra a Classe atual e envia a nova Classe escolhida', async () => {
    render(<EditDossieDialog dossie={dossie} onClose={jest.fn()} />);

    const trigger = screen.getByRole('button', { name: 'Categoria (opcional)' });
    expect(trigger).toHaveTextContent('01.1 — Contratos');
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('option', { name: '01.3 — Atas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toMatchObject({ id: 'dossie-1', payload: { classeId: ATAS } });
  });

  it('num Dossiê encerrado, a Classe e o Arquivo são só leitura, com o motivo, e o resto salva', async () => {
    render(<EditDossieDialog dossie={{ ...dossie, status: 'ENCERRADO' }} onClose={jest.fn()} />);

    expect(screen.queryByRole('button', { name: 'Categoria (opcional)' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Arquivo' })).not.toBeInTheDocument();
    expect(screen.getByText('01.1 — Contratos')).toBeInTheDocument();
    expect(screen.getAllByText('Dossiê encerrado: reabra o Dossiê para mudar.')).toHaveLength(2);

    fireEvent.change(screen.getByDisplayValue('Contrato 42'), { target: { value: 'Contrato 43' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    const { payload } = mutate.mock.calls[0][0];
    expect(payload).toMatchObject({ nome: 'Contrato 43', arquivoId: null });
    expect(payload.classeId).toBeUndefined();
  });

  it('num Arquivo encerrado, a Classe e o Arquivo de um Dossiê aberto são só leitura, com o motivo', () => {
    const arquivo = { id: 'a1', codigo: 'FIN-2026-001', nome: 'Contratos de 2026', status: 'ENCERRADO' } as const;
    render(<EditDossieDialog dossie={{ ...dossie, arquivoId: 'a1', arquivo }} onClose={jest.fn()} />);

    expect(screen.queryByRole('button', { name: 'Categoria (opcional)' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Arquivo' })).not.toBeInTheDocument();
    expect(screen.getByText('FIN-2026-001 — Contratos de 2026')).toBeInTheDocument();
    expect(screen.getAllByText('Arquivo encerrado: reabra o Arquivo para mudar.')).toHaveLength(2);
  });

  it('mostra o Interessado atual e permite removê-lo', async () => {
    render(
      <EditDossieDialog
        dossie={{ ...dossie, interessadoNome: 'Empresa Ltda', interessadoDocumento: '11222333000181' }}
        onClose={jest.fn()}
      />,
    );
    expect(screen.getByLabelText('CPF/CNPJ do Interessado')).toHaveValue('11.222.333/0001-81');

    fireEvent.change(screen.getByLabelText('Interessado'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('CPF/CNPJ do Interessado'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0].payload).toMatchObject({
      interessadoNome: null,
      interessadoDocumento: null,
    });
  });
});
