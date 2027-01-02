import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import type { PermissaoDoDepartamento } from '@ged/types';
import { ApiError, apiClient } from '@/lib/api-client';
import { retryUnlessRefused } from '@/lib/query-retry';
import { DocumentDetailPageClient } from './document-detail-page-client';
import { comPerfil, perfilCom } from '../../../../../../test/perfil';

// A tela e os hooks de verdade: só a sessão, a navegação e a rede são simuladas.
const push = jest.fn();
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), request: jest.fn() },
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const FIN = { id: 'fin', nome: 'Financeiro' };
const RH = { id: 'rh', nome: 'Recursos Humanos' };
const HASH = 'a'.repeat(64);
const DOCUMENTO = {
  id: 'doc-1', nome: 'Contrato', descricao: 'Limpeza da sede', validade: '2030-01-01', vencido: false, nivelAcesso: 'RESTRITO',
  departamentoId: FIN.id, departamentoNome: FIN.nome, classeId: 'c1', classe: { id: 'c1', codigo: '020.1', nome: 'Contratos' },
  dossieId: 'd1', numeroProtocolo: '2026/000001', hashSha256: HASH, dataDocumento: '2026-01-02', origem: 'DIGITALIZADO',
  tipoDocumentalId: 't1', tipoDocumental: { id: 't1', nome: 'Ofício' }, interessadoNome: 'Maria da Silva',
  interessadoDocumento: '52998224725', arquivoNome: 'c.pdf', arquivoMimeType: 'application/pdf', arquivoTamanho: 2048,
  createdAt: '2026-01-05T02:30:00Z', updatedAt: '2026-02-06T15:00:00Z', exclusaoPendente: null as object | null,
  fundamento: 'DADOS_PESSOAIS' as string | null, fundamentoTexto: null as string | null,
  departamentosAdicionais: [] as object[], acessoUsuarioIds: [] as string[], acoes: ['BAIXAR'], protocoladoPor: 'Ana Souza',
  fase: 'CORRENTE', faseDesde: '2026-01-05', temporalidadeId: 'tt', vencimentoCorrente: '2031-01-02',
  vencimentoIntermediario: null, destinacao: 'ELIMINACAO', aptoTransferencia: false, aguardandoDestinacao: false,
};
const DOSSIE = { id: 'd1', nome: 'Fornecedores', departamentoId: FIN.id, arquivoId: 'a1' as string | null };
const ARQUIVO = { id: 'a1', codigo: 'FIN-2026-001', nome: 'Contratos 2026', enderecamentoId: 'l2', suporte: 'FISICO' };
const LOCAIS = [
  { id: 'l1', nivel: 'PREDIO', nome: 'Sede', paiId: null },
  { id: 'l2', nivel: 'CAIXA', nome: 'Caixa 7', paiId: 'l1' },
];
const TODAS: readonly PermissaoDoDepartamento[] = [
  'EDITAR_DOCUMENTOS', 'EXCLUIR', 'GERENCIAR_NIVEL_ACESSO', 'CLASSIFICAR', 'TRANSFERIR_RECOLHER',
];
const erro = (status: number) => new ApiError('Falhou', status, 'X');

const api = jest.mocked(apiClient);

interface Opcoes {
  readonly documento?: Partial<typeof DOCUMENTO> | Record<string, unknown> | ApiError;
  readonly dossie?: Partial<typeof DOSSIE> | ApiError;
  readonly arquivo?: ApiError;
  readonly permissoes?: readonly PermissaoDoDepartamento[];
  readonly modoUso?: 'RED' | 'GED';
}

function abrir({ documento = {}, dossie = {}, arquivo, permissoes = [], modoUso = 'GED' }: Opcoes = {}): void {
  (useSession as jest.Mock).mockReturnValue({
    data: {
      user: {
        id: 'u1', accessToken: 't', modoUso, departamentoAtivo: FIN,
      },
    },
    status: 'authenticated',
  });
  const respostas: Record<string, unknown> = {
    '/documents/doc-1': documento instanceof ApiError ? documento : { ...DOCUMENTO, ...documento },
    '/dossies/d1': dossie instanceof ApiError ? dossie : { ...DOSSIE, ...dossie },
    '/arquivos/a1': arquivo ?? ARQUIVO,
    '/enderecamentos': LOCAIS,
  };
  api.get.mockImplementation(async (path: string) => {
    const resposta = respostas[path] ?? respostas[path.split('?')[0] ?? ''] ?? (path.includes('?') ? { data: [], total: 0, page: 1, limit: 20 } : []);
    if (resposta instanceof ApiError) throw resposta;
    return resposta;
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: retryUnlessRefused } } })}>
      <DocumentDetailPageClient id="doc-1" />
    </QueryClientProvider>,
    comPerfil(perfilCom([{ ...FIN, permissoes }, RH])),
  );
}

/** Texto do valor de um campo dos Metadados. */
async function campo(nome: string): Promise<HTMLElement> {
  const rotulo = await within(await screen.findByRole('region', { name: 'Metadados' })).findByText(nome, { selector: 'dt' });
  return rotulo.nextElementSibling as HTMLElement;
}
const pedidos = () => api.get.mock.calls.map(([path]) => path);
const trilha = () =>
  within(screen.getByRole('navigation', { name: 'Trilha de navegação' }))
    .getAllByRole('listitem')
    .map((item) => [item.textContent, item.querySelector('a')?.getAttribute('href') ?? null]);
const botoes = () => within(screen.getByRole('group', { name: 'Ações do documento' })).queryAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);

beforeEach(() => jest.resetAllMocks());

describe('Metadados', () => {
  it('should show every field the API knows, with the dates on the days recorded', async () => {
    abrir();

    expect(await campo('Número de protocolo')).toHaveTextContent('2026/000001');
    expect(await campo('Tipo documental')).toHaveTextContent('Ofício');
    expect(await campo('Data do documento')).toHaveTextContent('02/01/2026');
    expect(await campo('Atualizado em')).toHaveTextContent('06/02/2026');
    expect(await campo('Origem')).toHaveTextContent('Digitalizado');
    expect(await campo('Interessado')).toHaveTextContent('Maria da Silva529.982.247-25');
    expect(await campo('Descrição')).toHaveTextContent('Limpeza da sede');
    expect(await campo('Departamento')).toHaveTextContent('Financeiro');
    expect(await campo('Classe')).toHaveTextContent('020.1 — Contratos');
    expect(await campo('Nível de acesso')).toHaveTextContent('Restrito');
    expect(await campo('Fundamento')).toHaveTextContent(/^Contém dados pessoais$/);
    expect(await campo('Validade')).toHaveTextContent('01/01/2030');
    expect(await campo('Arquivo enviado')).toHaveTextContent('c.pdf');
    expect(await campo('Tipo do arquivo enviado')).toHaveTextContent('application/pdf');
    expect(await campo('Tamanho')).toHaveTextContent('2 KB');
    expect(await campo('Hash SHA-256')).toHaveTextContent(HASH);
    // 02:30 em UTC ainda é a véspera em São Paulo.
    expect(screen.getByText(/protocolado por Ana Souza em 04\/01\/2026, às 23:30/i)).toBeInTheDocument();
  });

  it('should say "Não informado" in the empty ones', async () => {
    abrir({
      documento: {
        descricao: null, validade: null, tipoDocumental: null, origem: null, interessadoNome: null, interessadoDocumento: null,
        hashSha256: null, classe: null, classeId: null, dossieId: null, departamentoId: null, departamentoNome: null,
        protocoladoPor: null, fundamento: null,
      },
    });

    for (const nome of ['Descrição', 'Validade', 'Fundamento', 'Tipo documental', 'Origem', 'Interessado', 'Localização']) {
      expect(await campo(nome)).toHaveTextContent(/^Não informado$/);
    }
    expect(await campo('Hash SHA-256')).toHaveTextContent('Ainda não calculado');
    expect(await campo('Classe')).toHaveTextContent('Não classificado');
    expect(await campo('Dossiê')).toHaveTextContent('Avulso, fora de Dossiê');
    expect(await campo('Departamento')).toHaveTextContent('Sem departamento');
    expect(screen.getByText(/protocolado por usuário removido ou não registrado/i)).toBeInTheDocument();
  });

  it('should show the text of an "Outro" Fundamento, and none in a Público', async () => {
    abrir({ documento: { fundamento: 'OUTRO', fundamentoTexto: 'Acordo com o cliente' } });
    expect(await campo('Fundamento')).toHaveTextContent(/^Outro: Acordo com o cliente$/);
    cleanup();

    abrir({ documento: { nivelAcesso: 'PUBLICO', fundamento: null } });
    await campo('Nível de acesso');
    expect(screen.queryByText('Fundamento')).not.toBeInTheDocument();
  });

  it('should format a CNPJ and warn about an expired Validade', async () => {
    abrir({ documento: { interessadoDocumento: '11222333000181', vencido: true } });

    expect(await campo('Interessado')).toHaveTextContent('11.222.333/0001-81');
    expect(await campo('Validade')).toHaveTextContent('Vencido');
  });

  it('should name the departamentos adicionais and the type of each, also those not of the person', async () => {
    abrir({
      documento: {
        departamentosAdicionais: [
          { departamentoId: 'jur', nome: 'Jurídico', tipo: 'EDICAO' },
          { departamentoId: RH.id, nome: RH.nome, tipo: 'LEITURA' },
        ],
      },
    });

    const itens = within(await campo('Departamentos adicionais')).getAllByRole('listitem');
    expect(itens.map((item) => item.textContent)).toEqual(['JurídicoEdição', 'Recursos HumanosLeitura']);
  });

  it.each([
    ['RESTRITO', 'Nenhum'],
    ['PUBLICO', undefined],
    ['SIGILOSO', undefined],
  ])('should say there are none only in the level that can have them: %s', async (nivelAcesso, texto) => {
    abrir({ documento: { nivelAcesso } });
    await campo('Nível de acesso');

    const rotulo = screen.queryByText('Departamentos adicionais', { selector: 'dt' });
    expect(rotulo?.nextElementSibling?.textContent).toBe(texto);
  });

  it('should name a departamento that is not of the person', async () => {
    abrir({ documento: { departamentoId: 'jur', departamentoNome: 'Jurídico' } });

    expect(await campo('Departamento')).toHaveTextContent('Jurídico');
  });
});

describe('trilha e localização', () => {
  it('should lead from the Acervo to the Arquivo and the Dossiê, with their place', async () => {
    abrir();
    await waitFor(async () =>
      expect(await campo('Localização')).toHaveTextContent(/^FIN-2026-001 — Contratos 2026.*Sede.*Caixa 7/),
    );

    expect(trilha()).toEqual([
      ['Acervo', '/documents'],
      ['Arquivos', '/documents'],
      ['FIN-2026-001 — Contratos 2026', '/documents?arquivo=a1'],
      ['Fornecedores', '/documents?arquivo=a1&dossie=d1'],
      ['Contrato', null],
    ]);
    expect(within(await campo('Dossiê')).getByRole('link', { name: 'Fornecedores' })).toHaveAttribute(
      'href',
      '/documents?arquivo=a1&dossie=d1',
    );
  });

  it('should stop at the Dossiê when it is in no Arquivo', async () => {
    abrir({ dossie: { arquivoId: null } });

    expect(await screen.findAllByRole('link', { name: 'Fornecedores' })).toHaveLength(2);
    expect(trilha()).toEqual([
      ['Acervo', '/documents'],
      ['Dossiês', '/documents?view=dossies'],
      ['Fornecedores', '/documents?view=dossies&dossie=d1'],
      ['Contrato', null],
    ]);
    expect(await campo('Localização')).toHaveTextContent(/^Não informado$/);
  });

  it('should lead a document outside any Dossiê to Avulsos', async () => {
    abrir({ documento: { dossieId: null } });
    await campo('Dossiê');

    expect(trilha()).toEqual([
      ['Acervo', '/documents'],
      ['Avulsos', '/documents?view=avulsos'],
      ['Contrato', null],
    ]);
    expect(pedidos().filter((path) => /^\/(dossies|arquivos)\//.test(path))).toEqual([]);
  });

  it('should name neither the Dossiê nor the Arquivo when the person cannot open them', async () => {
    abrir({ dossie: erro(404) });

    await waitFor(async () => expect(await campo('Dossiê')).toHaveTextContent('Em um Dossiê a que você não tem acesso'));
    expect(await campo('Localização')).toHaveTextContent('Depende do Dossiê, a que você não tem acesso');
    expect(trilha()).toEqual([
      ['Acervo', '/documents'],
      ['Documentos', '/documents?view=documentos'],
      ['Contrato', null],
    ]);
  });

  it('should not mistake a failure for lack of access', async () => {
    abrir({ arquivo: erro(403), dossie: erro(400) });

    await waitFor(async () => expect(await campo('Dossiê')).toHaveTextContent('Não foi possível carregar o Dossiê'));
  });
});

describe('ações', () => {
  const TUDO = ['BAIXAR', 'EDITAR_DOCUMENTOS', 'GERENCIAR_NIVEL_ACESSO', 'EXCLUIR'];

  it('should offer Baixar to who can download, and nothing else without permission', async () => {
    abrir();
    await campo('Classe');
    expect(botoes()).toEqual(['Baixar']);
  });

  it('should hide Baixar when the API does not allow it', async () => {
    abrir({ permissoes: ['BAIXAR'], documento: { acoes: [] } });
    await campo('Classe');
    expect(botoes()).toEqual([]);
  });

  it('should offer every action to who can change the document, with Excluir inside the menu', async () => {
    abrir({ modoUso: 'RED', documento: { acoes: TUDO } });
    await campo('Categoria');

    expect(botoes()).toEqual(['Baixar', 'Alterar nível de acesso', 'Alterar classificação', 'Ações de Contrato']);
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Contrato' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Excluir']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Excluir' }));
    expect(screen.getByRole('dialog', { name: 'Excluir documento?' })).toBeInTheDocument();
  });

  it('should ask for the exclusion in GED', async () => {
    abrir({ documento: { acoes: ['EXCLUIR'] } });
    await campo('Classe');

    fireEvent.click(screen.getByRole('button', { name: 'Ações de Contrato' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Pedir exclusão' }));
    expect(screen.getByRole('dialog', { name: 'Pedir exclusão do documento?' })).toBeInTheDocument();
  });

  it.each([
    ['EDITAR_DOCUMENTOS', 'Alterar classificação'],
    ['GERENCIAR_NIVEL_ACESSO', 'Alterar nível de acesso'],
  ])('should offer what the API allows (%s), whatever the perfil in the active departamento', async (acao, botao) => {
    abrir({ documento: { acoes: [acao] } });
    await campo('Classe');
    expect(botoes()).toEqual([botao]);
  });

  it.each([
    ['GED', 'Classe', 'Alterar classificação'],
    ['RED', 'Categoria', 'Definir categoria'],
  ] as const)('should let who only classifies change the Classe of a document outside a Dossiê, in %s', async (modoUso, rotulo, botao) => {
    abrir({ modoUso, documento: { acoes: ['CLASSIFICAR'], dossieId: null } });
    await campo(rotulo);
    expect(botoes()).toEqual([botao]);
  });

  it('should not offer that on a document in a Dossiê, which uses the Classe of the Dossiê', async () => {
    abrir({ documento: { acoes: ['CLASSIFICAR'] } });
    await campo('Classe');
    expect(botoes()).toEqual([]);
  });

  it('should offer only Baixar on a document that the person can see but not change', async () => {
    abrir({ permissoes: TODAS });
    await campo('Classe');

    expect(botoes()).toEqual(['Baixar']);
    expect(screen.queryByRole('button', { name: 'Transferir' })).not.toBeInTheDocument();
  });

  it.each([
    ['u1', ['Baixar', 'Cancelar pedido de exclusão']],
    ['outro', ['Baixar']],
  ])('should let only who asked cancel a pending exclusion (%s), and tell its reason', async (solicitadaPor, esperado) => {
    abrir({
      documento: { acoes: ['BAIXAR', 'EXCLUIR'], exclusaoPendente: { solicitadaEm: '2026-03-04T15:00:00Z', solicitadaPor, motivo: 'Duplicado' } },
    });
    await campo('Classe');

    expect(botoes()).toEqual(esperado);
    expect(screen.getByText('Exclusão pendente')).toBeInTheDocument();
    expect(screen.getByText('Exclusão pedida em 04/03/2026, às 12:00. Motivo: Duplicado')).toBeInTheDocument();
  });

  it('should transfer from the Ciclo de vida, keeping the confirmation open if it fails', async () => {
    api.patch.mockRejectedValueOnce(erro(409)).mockResolvedValueOnce({});
    abrir({ documento: { acoes: ['TRANSFERIR_RECOLHER'] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Transferir' }));
    const janela = screen.getByRole('dialog', { name: 'Transferir documento?' });
    const confirmar = within(janela).getByRole('button', { name: 'Transferir' });
    expect(confirmar).toBeDisabled(); // antes do prazo, falta a justificativa
    fireEvent.change(within(janela).getByRole('textbox', { name: 'Justificativa' }), { target: { value: 'Mudança de sala' } });

    fireEvent.click(confirmar);
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(confirmar).toBeEnabled());
    fireEvent.click(confirmar);
    await waitFor(() => expect(janela).not.toBeInTheDocument());
    expect(api.patch.mock.calls[1]?.slice(0, 2)).toEqual(['/documents/doc-1/transferir', { justificativa: 'Mudança de sala' }]);
  });
});

describe('Modo de uso', () => {
  it('should show the Situação, and no Ciclo de vida, in RED', async () => {
    abrir({ modoUso: 'RED', documento: { situacao: 'ARQUIVADO', classe: null } });

    expect(await campo('Situação')).toHaveTextContent('Arquivado');
    expect(await campo('Categoria')).toHaveTextContent(/^Não informado$/);
    expect(screen.queryByRole('region', { name: 'Ciclo de vida' })).not.toBeInTheDocument();
    expect(screen.queryByText('Corrente')).not.toBeInTheDocument();
  });

  it('should show the Ciclo de vida, and no Situação, in GED', async () => {
    abrir();

    expect(await screen.findByRole('region', { name: 'Ciclo de vida' })).toHaveTextContent('Corrente');
    expect(screen.queryByText('Situação')).not.toBeInTheDocument();
  });
});

describe('documento que não abre', () => {
  it.each([400, 404])('should say at once that it was not found, with a way out (%i)', async (status) => {
    abrir({ documento: erro(status) });

    expect(await screen.findByText('Documento não encontrado.')).toBeInTheDocument();
    expect(screen.getByText(/pode estar na Lixeira, ter sido apagado, ou você não tem acesso a ele/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para o Acervo' })).toHaveAttribute('href', '/documents');
    expect(pedidos().filter((path) => path === '/documents/doc-1')).toHaveLength(1);
  });

  it('should not call a refused request "não encontrado"', async () => {
    abrir({ documento: erro(403) });

    expect(await screen.findByText('Erro ao carregar o documento.')).toBeInTheDocument();
    expect(screen.queryByText('Documento não encontrado.')).not.toBeInTheDocument();
  });
});
