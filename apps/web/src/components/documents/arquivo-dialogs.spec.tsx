import type { ReactElement } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { ACOES_NO_ARQUIVO, type AcaoNoArquivo, type MeResponseDto } from '@ged/types';
import type { ArquivoDto } from '@/types';
import { apiClient } from '@/lib/api-client';
import { CreateArquivoDialog } from './create-arquivo-dialog';
import { EditArquivoDialog } from './edit-arquivo-dialog';
import { comPerfil, perfilCom } from '../../../test/perfil';

// As janelas e os hooks de verdade: só a sessão e a rede são simuladas.
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/lib/api-client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn() },
}));

const FIN = { id: 'b7f1a1de-0000-4000-8000-000000000001', nome: 'Financeiro' };
const RH = { id: 'b7f1a1de-0000-4000-8000-000000000002', nome: 'Recursos Humanos' };
const JUR = { id: 'b7f1a1de-0000-4000-8000-000000000003', nome: 'Jurídico' };
const MARIA = { id: 'b7f1a1de-0000-4000-8000-000000000004', nome: 'Maria' };
const DATAS = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
const SEDE = { id: 'b7f1a1de-0000-4000-8000-000000000005', nome: 'Sede', nivel: 'PREDIO', paiId: null, ...DATAS };
const SALA = { id: 'b7f1a1de-0000-4000-8000-000000000006', nome: 'Sala 2', nivel: 'SALA', paiId: SEDE.id, ...DATAS };

const ARQUIVO: ArquivoDto = {
  id: 'a1', codigo: 'RH-2025-003', ano: 2025, sequencia: 3, nome: 'Admissões', descricao: null, departamentoId: RH.id, departamentoNome: RH.nome,
  departamentosAdicionais: [{ departamentoId: FIN.id, nome: FIN.nome, tipo: 'EDICAO' }], status: 'ABERTO', nivelAcesso: 'RESTRITO', suporte: 'FISICO', enderecamentoId: SALA.id,
  responsavel: MARIA, dataAbertura: '2025-01-02', dataEncerramento: null, encerradoPorId: null, dossiesCount: 0, temDossies: false,
  acoes: ACOES_NO_ARQUIVO, ...DATAS,
};

const api = jest.mocked(apiClient);
let respostas: Record<string, unknown>;
let perfil: MeResponseDto;

function entrar(user: Record<string, unknown> = {}): void {
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: {
      user: {
        id: MARIA.id, role: 'VIEWER', permissoesDaEmpresa: ['ACESSAR_TODOS_DEPARTAMENTOS'], accessToken: 't',
        modoUso: 'GED', departamentoAtivo: FIN, ...user,
      },
    },
    status: 'authenticated',
  });
}

async function abrir(janela: ReactElement): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{janela}</QueryClientProvider>, comPerfil(perfil));
  await waitFor(() => expect(client.isFetching()).toBe(0));
}

const escolher = (campo: string, opcao: string) => {
  fireEvent.click(screen.getByRole('button', { name: campo }));
  fireEvent.click(screen.getByRole('option', { name: opcao }));
};
const nomear = () => fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: 'Contratos' } });
const enviar = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }));
const tipoDe = (departamento: string, tipo: string) =>
  within(screen.getByRole('group', { name: `Tipo de acesso de ${departamento}` })).getByRole('radio', { name: tipo });
const secao = (nome: string) => within(screen.getByRole('group', { name: nome }));

async function criar(): Promise<unknown> {
  nomear();
  enviar('Criar Arquivo');
  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  return api.post.mock.calls[0]?.[1];
}

async function salvar(): Promise<unknown> {
  enviar('Salvar');
  await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
  return api.patch.mock.calls[0]?.[1];
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-06-15T15:00:00Z'), advanceTimers: true });
  jest.clearAllMocks();
  Element.prototype.scrollIntoView = jest.fn();
  entrar();
  perfil = perfilCom([{ ...FIN, sigla: 'FIN' }, { ...RH, sigla: 'RH' }]);
  respostas = {
    '/arquivos/departamentos': [FIN, RH, JUR],
    '/enderecamentos': [SEDE, SALA],
    '/arquivos/responsaveis': [MARIA],
  };
  api.get.mockImplementation(async (caminho: string) => {
    if (caminho in respostas) return respostas[caminho];
    throw new Error(`Sem resposta para ${caminho}`);
  });
  api.post.mockResolvedValue({});
  api.patch.mockResolvedValue({});
});

afterEach(() => jest.useRealTimers());

describe('Novo Arquivo', () => {
  it('should group every field in the three sections', async () => {
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);

    const identificacao = secao('Identificação');
    expect(identificacao.getByLabelText(/^Nome/)).toBeInTheDocument();
    expect(identificacao.getByLabelText('Descrição')).toBeInTheDocument();
    expect(identificacao.getByLabelText('Responsável')).toHaveTextContent('Maria');
    expect(identificacao.getByLabelText('Data de abertura')).toHaveTextContent('15/06/2026');
    const acesso = secao('Acesso');
    expect(acesso.getByLabelText('Nível de acesso')).toHaveTextContent('Restrito (padrão)');
    expect(acesso.getByLabelText('Departamentos adicionais com acesso')).toBeInTheDocument();
    const guarda = secao('Suporte e localização');
    expect(guarda.getByLabelText('Suporte')).toHaveTextContent('Físico');
    expect(guarda.getByLabelText('Localização física')).toBeInTheDocument();
  });

  it('should show the Departamento ativo as text, with no way to choose another', async () => {
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);

    expect(screen.getByText('Financeiro')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Departamento(?!s adicionais)/ })).not.toBeInTheDocument();
  });

  it('should preview the code up to the year, and say the number comes on creation', async () => {
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);

    expect(await screen.findByText('FIN-2026-…')).toBeInTheDocument();
    expect(screen.getByText(/O número é dado ao criar/)).toBeInTheDocument();
    expect(screen.queryByText(/2026-\d/)).not.toBeInTheDocument();
  });

  it('should follow the calendar of the instance, as the server does, on New Year’s Eve', async () => {
    jest.setSystemTime(new Date('2027-01-01T01:30:00Z')); // 22h30 de 31/12 em São Paulo
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);

    expect(await screen.findByText('FIN-2026-…')).toBeInTheDocument();
    expect(await criar()).toMatchObject({ dataAbertura: '2026-12-31' });
  });

  it('should explain the code without a sigla when the perfil does not bring it', async () => {
    perfil = perfilCom([RH]);
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);

    expect(screen.getByText('Sigla do departamento, ano e número')).toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
  });

  it('should hide the Endereçamento, and not send it, for a digital Arquivo', async () => {
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);
    escolher('Localização física', 'Sede / Sala 2');
    escolher('Suporte', 'Digital');

    expect(screen.queryByLabelText('Localização física')).not.toBeInTheDocument();
    expect(screen.getByText(/Sede \/ Sala 2.* não será gravado/)).toBeInTheDocument();
    expect(await criar()).toMatchObject({ suporte: 'DIGITAL', enderecamentoId: null });
  });

  it('should bring back the chosen place when the support is physical again', async () => {
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);
    escolher('Localização física', 'Sede / Sala 2');
    escolher('Suporte', 'Digital');
    escolher('Suporte', 'Híbrido');

    expect(screen.getByLabelText('Localização física')).toHaveTextContent('Sede / Sala 2');
    expect(await criar()).toMatchObject({ suporte: 'HIBRIDO', enderecamentoId: SALA.id });
  });

  it('should tell where the prazos come from only in GED', async () => {
    const quadro = /prazos de guarda vêm da Classe de cada Dossiê/;
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);
    expect(screen.getByText(quadro)).toBeInTheDocument();
  });

  it('should say nothing about prazos in RED', async () => {
    entrar({ modoUso: 'RED' });
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);
    expect(screen.queryByText(/prazo|Temporalidade|Classe|Fase/)).not.toBeInTheDocument();
  });

  it('should refuse a name or description out of the limits', async () => {
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: 'a' } });
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'x'.repeat(501) } });
    enviar('Criar Arquivo');

    expect(await screen.findByText('Mínimo 2 caracteres')).toBeInTheDocument();
    expect(screen.getByText('Máximo 500 caracteres')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('Novo Arquivo de quem só gerencia os Arquivos do departamento', () => {
  beforeEach(() => {
    entrar({ permissoesDaEmpresa: [] });
    perfil = perfilCom([{ ...FIN, permissoes: ['VISUALIZAR', 'GERENCIAR_ARQUIVOS'] }]);
  });

  it('should offer every active departamento to share the Arquivo with', async () => {
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Departamentos adicionais com acesso' }));

    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Recursos Humanos', 'Jurídico']);
  });

  it('should send each one with its type, Leitura unless another is chosen', async () => {
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);
    escolher('Departamentos adicionais com acesso', 'Recursos Humanos');
    fireEvent.click(screen.getByRole('option', { name: 'Jurídico' }));
    fireEvent.click(tipoDe('Jurídico', 'Edição'));

    expect(await criar()).toMatchObject({
      departamentosAdicionais: [
        { departamentoId: RH.id, tipo: 'LEITURA' },
        { departamentoId: JUR.id, tipo: 'EDICAO' },
      ],
    });
  });

  it('should say the Nível de acesso it takes, with no way to choose it, and send none', async () => {
    await abrir(<CreateArquivoDialog onClose={jest.fn()} />);

    expect(secao('Acesso').getByText('Restrito (padrão)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nível de acesso' })).not.toBeInTheDocument();
    expect(await criar()).toMatchObject({ nivelAcesso: undefined });
  });
});

describe('Editar Arquivo conforme o que a pessoa pode nele', () => {
  const comAcoes = (...acoes: AcaoNoArquivo[]): ArquivoDto => ({ ...ARQUIVO, acoes });
  const enviado = async (): Promise<unknown> => JSON.parse(JSON.stringify(await salvar()));

  it('should only show the level and the departamentos to who manages it from an additional departamento', async () => {
    await abrir(<EditArquivoDialog arquivo={comAcoes('GERENCIAR_ARQUIVOS')} onClose={jest.fn()} />);

    const acesso = secao('Acesso');
    expect(acesso.getByText('Restrito')).toBeInTheDocument();
    expect(acesso.getByText('Financeiro: Edição')).toBeInTheDocument();
    expect(acesso.queryByRole('radio')).not.toBeInTheDocument();
    expect(acesso.queryByRole('button')).not.toBeInTheDocument();
    nomear();
    expect(await enviado()).toEqual({
      nome: 'Contratos', descricao: null, enderecamentoId: SALA.id, suporte: 'FISICO', dataAbertura: '2025-01-02',
    });
  });

  it('should let who only manages the level change just that', async () => {
    await abrir(<EditArquivoDialog arquivo={comAcoes('GERENCIAR_NIVEL_ACESSO')} onClose={jest.fn()} />);

    expect(screen.getByText('Admissões')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Suporte e localização' })).not.toBeInTheDocument();
    escolher('Nível de acesso', 'Sigiloso');
    expect(await enviado()).toEqual({ nivelAcesso: 'SIGILOSO' });
    const pedidos = api.get.mock.calls.map(([caminho]) => caminho);
    expect(pedidos).not.toContain('/arquivos/responsaveis');
    expect(pedidos).not.toContain('/arquivos/departamentos');
  });
});

describe('Editar Arquivo de outro departamento', () => {
  it.each([
    ['listed', MARIA, 'Maria'],
    ['inactive or of another department', { id: 'b7f1a1de-0000-4000-8000-000000000009', nome: 'João' }, 'João'],
    ['missing or removed', null, 'Sem responsável'],
  ])('should send back only what it read, without the Responsável, when that is %s', async (_, responsavel, nome) => {
    await abrir(<EditArquivoDialog arquivo={{ ...ARQUIVO, responsavel }} onClose={jest.fn()} />);

    expect(screen.getByLabelText('Responsável')).toHaveTextContent(nome);
    nomear();
    expect(await salvar()).toEqual({
      nome: 'Contratos', descricao: null, enderecamentoId: SALA.id, suporte: 'FISICO',
      dataAbertura: '2025-01-02', departamentosAdicionais: [{ departamentoId: FIN.id, tipo: 'EDICAO' }], nivelAcesso: 'RESTRITO',
    });
  });

  it('should send the Responsável when it changes, also to none', async () => {
    await abrir(<EditArquivoDialog arquivo={ARQUIVO} onClose={jest.fn()} />);
    escolher('Responsável', 'Sem responsável');
    expect(await salvar()).toMatchObject({ responsavelId: null });
  });

  it('should show the refusal of the API and stay open', async () => {
    const onClose = jest.fn();
    api.patch.mockRejectedValue(new Error('Um ou mais departamentos vinculados não foram encontrados'));
    await abrir(<EditArquivoDialog arquivo={{ ...ARQUIVO, departamentosAdicionais: [{ departamentoId: 'nao-e-uuid', nome: 'X', tipo: 'LEITURA' }] }} onClose={onClose} />);
    nomear();
    await salvar();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Um ou mais departamentos vinculados não foram encontrados'),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Nome/)).toHaveValue('Contratos');
  });

  it('should show the department of the Arquivo, and never send one', async () => {
    await abrir(<EditArquivoDialog arquivo={ARQUIVO} onClose={jest.fn()} />);

    expect(screen.getByText('Recursos Humanos')).toBeInTheDocument();
    expect(screen.queryByText(/Código a ser gerado/)).not.toBeInTheDocument();
    nomear();
    const enviado = await salvar();
    expect(enviado).toMatchObject({ nome: 'Contratos', departamentosAdicionais: [{ departamentoId: FIN.id, tipo: 'EDICAO' }], enderecamentoId: SALA.id });
    expect(enviado).not.toHaveProperty('departamentoId');
  });

  it('should drop the place when the support becomes digital, saying so', async () => {
    await abrir(<EditArquivoDialog arquivo={ARQUIVO} onClose={jest.fn()} />);
    escolher('Suporte', 'Digital');

    expect(screen.getByText(/Sede \/ Sala 2.* não será gravado/)).toBeInTheDocument();
    expect(await salvar()).toMatchObject({ suporte: 'DIGITAL', enderecamentoId: null });
  });

  it('should keep the place already registered in a digital Arquivo', async () => {
    await abrir(<EditArquivoDialog arquivo={{ ...ARQUIVO, suporte: 'DIGITAL' }} onClose={jest.fn()} />);

    expect(screen.queryByLabelText('Localização física')).not.toBeInTheDocument();
    expect(screen.getByText(/ainda tem um local registrado: Sede \/ Sala 2/)).toBeInTheDocument();
    nomear();
    expect(await salvar()).toMatchObject({ enderecamentoId: SALA.id });
  });

  it('should change the type of a departamento, saying what each one allows', async () => {
    await abrir(<EditArquivoDialog arquivo={ARQUIVO} onClose={jest.fn()} />);

    expect(screen.getByText(/^Leitura: só ver\. Edição: também/)).toBeInTheDocument();
    fireEvent.click(tipoDe('Financeiro', 'Leitura'));
    expect(await salvar()).toMatchObject({ departamentosAdicionais: [{ departamentoId: FIN.id, tipo: 'LEITURA' }] });
  });

  it('should keep, by name, the departamentos that are no longer active', async () => {
    const DESATIVADO = { departamentoId: JUR.id, nome: JUR.nome, tipo: 'LEITURA' as const };
    respostas['/arquivos/departamentos'] = [FIN, RH];
    await abrir(
      <EditArquivoDialog arquivo={{ ...ARQUIVO, departamentosAdicionais: [...ARQUIVO.departamentosAdicionais, DESATIVADO] }} onClose={jest.fn()} />,
    );

    const adicionais = screen.getByLabelText('Departamentos adicionais com acesso');
    expect(adicionais).toHaveTextContent('Financeiro');
    expect(screen.getByText('Jurídico').closest('li')).toHaveTextContent('Desativado');
    fireEvent.click(adicionais);
    fireEvent.click(screen.getByRole('button', { name: 'Limpar seleção' }));
    expect(await salvar()).toMatchObject({ departamentosAdicionais: [{ departamentoId: JUR.id, tipo: 'LEITURA' }] });
  });
});
