import type { ReactElement } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { ACOES_NO_ARQUIVO, ACOES_NO_DOSSIE, type AcaoNoDossie, type PermissaoDoDepartamento } from '@ged/types';
import type { ArquivoDto, DossieDto } from '@/types';
import { apiClient } from '@/lib/api-client';
import { CreateDossieDialog } from './create-dossie-dialog';
import { EditDossieDialog } from './edit-dossie-dialog';
import { ArquivoPanel } from './explorer/arquivo-panel';
import { comPerfil, perfilCom } from '../../../test/perfil';

// As janelas e os hooks de verdade: só a sessão, a URL e a rede são simuladas.
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/documents',
  useSearchParams: () => new URLSearchParams('arquivo=a1'),
}));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn() },
}));

const FIN = { id: 'b7f1a1de-0000-4000-8000-000000000001', nome: 'Financeiro' };
const RH = { id: 'b7f1a1de-0000-4000-8000-000000000002', nome: 'Recursos Humanos' };
const DATAS = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
const classe = (final: string, codigo: string, nome: string, extra: object = {}) => ({
  id: `b7f1a1de-0000-4000-8000-0000000000${final}`,
  codigo, nome, descricao: null, isActive: true, classeMaeId: null, departamentoIds: [], folha: true, ...DATAS, ...extra,
});
const CONTRATOS = classe('10', '01.1', 'Contratos');
const ATAS = classe('11', '01.2', 'Atas');
const INATIVA = classe('12', '09', 'Extinta', { isActive: false });
const DO_RH_SO = classe('13', '08', 'Só do RH', { departamentoIds: [RH.id] });
const VIGENTE = {
  id: 't1', classeId: CONTRATOS.id, versao: 2, prazoCorrente: 1, prazoIntermediario: 5, unidade: 'ANOS',
  eventoInicio: 'ENCERRAMENTO_DOSSIE', destinacao: 'ELIMINACAO', baseLegal: 'Lei 1', observacao: null,
  vigenteDesde: '2026-01-01', criadoPor: null, createdAt: DATAS.createdAt,
};
const ARQUIVO: ArquivoDto = {
  id: 'b7f1a1de-0000-4000-8000-000000000020', codigo: 'FIN-2026-001', ano: 2026, sequencia: 1, nome: 'Geral', descricao: null,
  departamentoId: FIN.id, departamentoNome: FIN.nome, departamentosAdicionais: [], status: 'ABERTO', nivelAcesso: 'RESTRITO',
  suporte: 'DIGITAL', enderecamentoId: null, responsavel: null, dataAbertura: '2026-01-02', dataEncerramento: null,
  encerradoPorId: null, dossiesCount: 0, temDossies: false, acoes: ACOES_NO_ARQUIVO, ...DATAS,
};
const DO_RH: ArquivoDto = {
  ...ARQUIVO, id: 'b7f1a1de-0000-4000-8000-000000000021', codigo: 'RH-2026-009', nome: 'Compartilhado',
  departamentoId: RH.id, departamentoNome: RH.nome, departamentosAdicionais: [{ departamentoId: FIN.id, nome: FIN.nome, tipo: 'LEITURA' }],
};
const DOSSIE: DossieDto = {
  id: 'd1', nome: 'Processo 1', descricao: null, status: 'ABERTO', dataAbertura: '2026-01-02', dataEncerramento: null,
  departamentoId: FIN.id, arquivoId: null, nivelAcesso: 'RESTRITO', interessadoNome: null, interessadoDocumento: null,
  classeId: CONTRATOS.id, temporalidadeId: null, documentsCount: 0, acoes: ACOES_NO_DOSSIE, ...DATAS,
};

const api = jest.mocked(apiClient);
let respostas: Record<string, unknown>;

function entrar(user: Record<string, unknown> = {}): void {
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: {
      user: {
        id: 'u1', accessToken: 't', modoUso: 'GED',
        departamentoAtivo: FIN, ...user,
      },
    },
    status: 'authenticated',
  });
}

async function abrir(janela: ReactElement, permissoes?: readonly PermissaoDoDepartamento[], outros = [RH]): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{janela}</QueryClientProvider>, comPerfil(perfilCom([{ ...FIN, ...(permissoes && { permissoes }) }, ...outros])));
  await waitFor(() => expect(client.isFetching()).toBe(0));
}

const campo = (nome: string) => screen.getByLabelText(nome, { selector: 'button' });
const opcoes = (nome: string): (string | null)[] => {
  fireEvent.click(campo(nome));
  return screen.getAllByRole('option').map((o) => o.textContent);
};
const escolher = (nome: string, opcao: string) => {
  fireEvent.click(campo(nome));
  fireEvent.click(screen.getByRole('option', { name: opcao }));
};
const nomear = () => fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: 'Processo 2' } });
const enviar = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }));
const secao = (nome: string) => within(screen.getByRole('group', { name: nome }));

async function criar(): Promise<unknown> {
  nomear();
  enviar('Criar Dossiê');
  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  return api.post.mock.calls[0]?.[1];
}

beforeEach(() => {
  jest.clearAllMocks();
  Element.prototype.scrollIntoView = jest.fn();
  entrar();
  respostas = {
    '/departments': [FIN, RH],
    '/classes': [CONTRATOS, ATAS, INATIVA, DO_RH_SO],
    '/classes/temporalidades-vigentes': [VIGENTE],
    '/arquivos': { data: [ARQUIVO, DO_RH], total: 2, page: 1, limit: 100 },
    [`/arquivos/${ARQUIVO.id}`]: ARQUIVO,
    [`/arquivos/${DO_RH.id}`]: DO_RH,
    '/dossies': { data: [], total: 0, page: 1, limit: 20 },
    '/dossies/indicadores': { total: 0, usaClasse: true },
    '/enderecamentos': [],
  };
  api.get.mockImplementation(async (caminho: string) => {
    const { pathname } = new URL(caminho, 'http://ged.local');
    if (pathname in respostas) return respostas[pathname];
    throw new Error(`Sem resposta para ${pathname}`);
  });
  api.post.mockResolvedValue({});
  api.patch.mockResolvedValue({});
});

const pediuPrazos = () => api.get.mock.calls.some(([caminho]) => caminho.includes('temporalidades'));

describe('Novo Dossiê', () => {
  it('should group every field in sections, with the Departamento ativo as text', async () => {
    await abrir(<CreateDossieDialog onClose={jest.fn()} />);

    expect(screen.getByText('Financeiro')).toBeInTheDocument();
    const identificacao = secao('Identificação');
    for (const rotulo of [/^Nome/, 'Descrição', 'Interessado', 'CPF/CNPJ do Interessado']) {
      expect(identificacao.getByLabelText(rotulo)).toBeInTheDocument();
    }
    const guarda = secao('Arquivo e Classe');
    expect(guarda.getByLabelText('Arquivo')).toBeInTheDocument();
    expect(guarda.getByLabelText('Classe')).toBeInTheDocument();
    expect(secao('Acesso').getByLabelText('Nível de acesso')).toBeInTheDocument();
  });

  it('should show the Temporalidade of the chosen Classe', async () => {
    await abrir(<CreateDossieDialog onClose={jest.fn()} />);
    expect(screen.getByText(/Escolha a Classe, obrigatória no GED/)).toBeInTheDocument();
    escolher('Classe', '01.1 — Contratos');

    expect(screen.getByText('1 ano, a partir do encerramento do Dossiê')).toBeInTheDocument();
    expect(screen.getByText('5 anos')).toBeInTheDocument();
    expect(screen.getByText('Eliminação')).toBeInTheDocument();
    expect(screen.getByText(/documentos deste Dossiê seguem esta Classe/)).toBeInTheDocument();
  });

  it('should say that the chosen Classe has no Temporalidade', async () => {
    await abrir(<CreateDossieDialog onClose={jest.fn()} />);
    escolher('Classe', '01.2 — Atas');
    expect(screen.getByText(/Esta Classe ainda não tem Temporalidade/)).toBeInTheDocument();
  });

  it('should not claim that a Classe has no Temporalidade when it could not be read', async () => {
    delete respostas['/classes/temporalidades-vigentes'];
    await abrir(<CreateDossieDialog onClose={jest.fn()} />);
    escolher('Classe', '01.2 — Atas');
    expect(screen.getByText(/Não foi possível carregar a Temporalidade/)).toBeInTheDocument();
    expect(screen.queryByText(/ainda não tem Temporalidade/)).not.toBeInTheDocument();
  });

  it('should call the Classe "Categoria (opcional)" in RED, removable and without prazos', async () => {
    entrar({ modoUso: 'RED' });
    await abrir(<CreateDossieDialog onClose={jest.fn()} />);
    expect(secao('Arquivo e categoria').getByLabelText('Categoria (opcional)')).toBeInTheDocument();
    escolher('Categoria (opcional)', '01.1 — Contratos');

    expect(screen.queryByText(/prazo|Temporalidade|Classe|Fase|Eliminação/)).not.toBeInTheDocument();
    expect(pediuPrazos()).toBe(false);
    escolher('Categoria (opcional)', 'Sem categoria');
    expect(await criar()).toMatchObject({ classeId: undefined });
  });

  it('should be avulso by default, and offer only Arquivos the API accepts', async () => {
    entrar({ modoUso: 'RED' });
    await abrir(<CreateDossieDialog onClose={jest.fn()} />);

    expect(campo('Arquivo')).toHaveTextContent('Nenhum (dossiê avulso)');
    // O do RH é só compartilhado: o Dossiê precisa ser do departamento dono do Arquivo.
    expect(opcoes('Arquivo')).toEqual(['Nenhum (dossiê avulso)', 'FIN-2026-001 — Geral']);
    fireEvent.click(screen.getByRole('option', { name: 'FIN-2026-001 — Geral' }));
    expect(await criar()).toMatchObject({ arquivoId: ARQUIVO.id, departamentoId: FIN.id });
  });
});

describe('Novo Dossiê de quem não gerencia o Nível de acesso', () => {
  it('should say the level it takes, with no way to choose it, and send none', async () => {
    entrar({ modoUso: 'RED' });
    await abrir(<CreateDossieDialog onClose={jest.fn()} />, ['VISUALIZAR', 'GERENCIAR_DOSSIES']);

    expect(secao('Acesso').getByText('Restrito, ou o do arquivo se for mais restrito')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nível de acesso' })).not.toBeInTheDocument();
    expect(campo('Categoria (opcional)')).toBeInTheDocument();
    expect(await criar()).toMatchObject({ nivelAcesso: undefined });
  });
});

describe('Vincular dossiê, dentro de um Arquivo', () => {
  it('should open with that Arquivo chosen, and not count it as a change', async () => {
    entrar({ modoUso: 'RED' });
    respostas['/arquivos'] = { data: [], total: 0, page: 1, limit: 100 }; // fora das 100 primeiras
    await abrir(<ArquivoPanel arquivoId={ARQUIVO.id} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Vincular dossiê' }));

    await waitFor(() => expect(campo('Arquivo')).toHaveTextContent('FIN-2026-001 — Geral'));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Vincular dossiê' }));
    expect(await criar()).toMatchObject({ arquivoId: ARQUIVO.id });
  });

  it.each([
    ['encerrado', { ...ARQUIVO, status: 'ENCERRADO' }, /Reabra o arquivo para vincular/],
    ['de outro departamento', { ...DO_RH, id: ARQUIVO.id }, /Só Recursos Humanos, dono deste arquivo/],
    // Reabrir não bastaria: o Dossiê continuaria sendo de outro departamento.
    ['de outro departamento e encerrado', { ...DO_RH, id: ARQUIVO.id, status: 'ENCERRADO' }, /Só Recursos Humanos/],
  ])('should explain why an Arquivo %s takes no Dossiê', async (_, arquivo, motivo) => {
    respostas[`/arquivos/${ARQUIVO.id}`] = arquivo;
    await abrir(<ArquivoPanel arquivoId={ARQUIVO.id} />, undefined, []);

    expect(await screen.findByText(motivo)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vincular dossiê' })).not.toBeInTheDocument();
  });

  it('should only say whose Arquivo it is to who also has a perfil in the owner', async () => {
    await abrir(<ArquivoPanel arquivoId={DO_RH.id} />);

    expect(await screen.findByText('Este arquivo é de outro departamento: Recursos Humanos.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vincular dossiê' })).not.toBeInTheDocument();
  });
});

describe('Editar Dossiê', () => {
  async function salvar(): Promise<unknown> {
    enviar('Salvar');
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    return api.patch.mock.calls[0]?.[1];
  }

  it('should show the department of the Dossiê, not the active one, and never send one', async () => {
    await abrir(<EditDossieDialog dossie={{ ...DOSSIE, departamentoId: RH.id }} onClose={jest.fn()} />);

    expect(screen.getByText('Recursos Humanos')).toBeInTheDocument();
    expect(screen.queryByText('Financeiro')).not.toBeInTheDocument();
    expect(opcoes('Arquivo')).toEqual(['Nenhum (dossiê avulso)', 'RH-2026-009 — Compartilhado']);
    fireEvent.click(screen.getByRole('option', { name: 'Nenhum (dossiê avulso)' }));
    nomear();
    expect(await salvar()).not.toHaveProperty('departamentoId');
  });

  it('should show and keep an Arquivo that is not among the options', async () => {
    respostas['/arquivos'] = { data: [], total: 0, page: 1, limit: 100 };
    await abrir(<EditDossieDialog dossie={{ ...DOSSIE, arquivoId: ARQUIVO.id }} onClose={jest.fn()} />);

    expect(campo('Arquivo')).toHaveTextContent('FIN-2026-001 — Geral');
    nomear();
    expect(await salvar()).toMatchObject({ arquivoId: ARQUIVO.id });
  });

  it.each([
    ['inactive', INATIVA, '09 — Extinta'],
    ['of other departments', DO_RH_SO, '08 — Só do RH'],
  ])('should show, and not send, the current Classe when it is %s', async (_, { id }, rotulo) => {
    await abrir(<EditDossieDialog dossie={{ ...DOSSIE, classeId: id }} onClose={jest.fn()} />);
    expect(campo('Classe')).toHaveTextContent(rotulo);
    nomear();
    expect(await salvar()).toEqual({
      nome: 'Processo 2', descricao: null, arquivoId: null, classeId: undefined, nivelAcesso: 'RESTRITO',
      interessadoNome: null, interessadoDocumento: null,
    });
  });

  // As permissões são as do departamento do Dossiê, e não as do Departamento ativo.
  const comAcoes = (...acoes: AcaoNoDossie[]): DossieDto => ({ ...DOSSIE, acoes });

  it('should only show the Classe and the Nível to who only manages the Dossiês, and never send them', async () => {
    await abrir(<EditDossieDialog dossie={comAcoes('GERENCIAR_DOSSIES')} onClose={jest.fn()} />);

    expect(await screen.findByText('01.1 — Contratos')).toBeInTheDocument();
    expect(secao('Acesso').getByText('Restrito')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Classe|Nível de acesso)$/ })).not.toBeInTheDocument();
    nomear();
    const enviado = await salvar();
    expect(enviado).toMatchObject({ nome: 'Processo 2', arquivoId: null });
    expect(enviado).toMatchObject({ classeId: undefined, nivelAcesso: undefined });
  });

  it.each([
    ['CLASSIFICAR', 'Classe', '01.2 — Atas', { classeId: ATAS.id }],
    ['GERENCIAR_NIVEL_ACESSO', 'Nível de acesso', 'Sigiloso', { nivelAcesso: 'SIGILOSO' }],
  ] as const)('should let who only has %s change just the %s', async (acao, rotulo, opcao, pedido) => {
    await abrir(<EditDossieDialog dossie={comAcoes(acao)} onClose={jest.fn()} />, ['VISUALIZAR']);

    expect(screen.getByText('Processo 1')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Arquivo')).not.toBeInTheDocument();
    escolher(rotulo, opcao);
    expect(JSON.parse(JSON.stringify(await salvar()))).toEqual(pedido);
  });

  it('should just close when who cannot manage the Dossiês changed nothing', async () => {
    const onClose = jest.fn();
    await abrir(<EditDossieDialog dossie={comAcoes('CLASSIFICAR')} onClose={onClose} />);
    enviar('Salvar');

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.patch).not.toHaveBeenCalled();
  });

  it('should say that what is already closed keeps its own Temporalidade', async () => {
    await abrir(<EditDossieDialog dossie={DOSSIE} onClose={jest.fn()} />);
    expect(screen.getByText('5 anos')).toBeInTheDocument();
    expect(screen.getByText(/já foi encerrado mantém a versão/)).toBeInTheDocument();
  });

  it('should save a Dossiê without Classe, as before', async () => {
    await abrir(<EditDossieDialog dossie={{ ...DOSSIE, classeId: null }} onClose={jest.fn()} />);
    nomear();
    expect(await salvar()).toMatchObject({ nome: 'Processo 2', classeId: undefined });
  });

  it('should offer "Sem categoria" in RED only while there is none, because the API cannot remove it', async () => {
    entrar({ modoUso: 'RED' });
    await abrir(<EditDossieDialog dossie={DOSSIE} onClose={jest.fn()} />);
    expect(opcoes('Categoria (opcional)')).not.toContain('Sem categoria');
    expect(pediuPrazos()).toBe(false);
  });
});
