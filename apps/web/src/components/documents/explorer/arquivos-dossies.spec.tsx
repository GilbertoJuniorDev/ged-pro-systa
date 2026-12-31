import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { ACOES_NO_ARQUIVO, ACOES_NO_DOSSIE, type PermissaoDoDepartamento } from '@ged/types';
import { ApiError, apiClient } from '@/lib/api-client';
import { DocumentsPageClient } from '@/app/(dashboard)/documents/_components/documents-page-client';
import { ArquivosPageClient } from '@/app/(dashboard)/documents/arquivos/_components/arquivos-page-client';
import { comPerfil, perfilCom } from '../../../../test/perfil';

// As telas e os hooks de verdade: só a sessão, a URL e a rede são simuladas.
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const uuid = (n: number) => `b7f1a1de-0000-4000-8000-00000000000${n}`;
const FIN = { id: uuid(1), nome: 'Financeiro' };
const RH = { id: uuid(2), nome: 'Recursos Humanos' };
const DATAS = { createdAt: '2026-01-02T15:00:00Z', updatedAt: '2026-02-03T15:00:00Z' };
const LOCAIS = [
  { id: uuid(3), nivel: 'PREDIO', nome: 'Sede', paiId: null, ...DATAS },
  { id: uuid(4), nivel: 'CAIXA', nome: 'Caixa 7', paiId: uuid(3), ...DATAS },
];
const CLASSE = { id: uuid(5), codigo: '010', nome: 'Pessoal', isActive: true, folha: true, departamentoIds: [] };
const ARQUIVO = {
  id: 'a1', codigo: 'FIN-2026-001', ano: 2026, sequencia: 1, nome: 'Contratos', descricao: 'Contratos da sede',
  departamentoId: FIN.id, departamentoNome: FIN.nome, departamentosAdicionais: [{ departamentoId: RH.id, nome: RH.nome, tipo: 'EDICAO' }], status: 'ABERTO', nivelAcesso: 'RESTRITO',
  suporte: 'FISICO', enderecamentoId: uuid(4), responsavel: { id: 'u2', nome: 'Maria' }, dataAbertura: '2026-01-02',
  dataEncerramento: null, encerradoPorId: null, dossiesCount: 0, temDossies: false, acoes: ACOES_NO_ARQUIVO, ...DATAS,
};
const DOSSIE = {
  id: 'd1', nome: 'Processo 1', descricao: 'Primeiro processo', status: 'ABERTO', dataAbertura: '2026-01-02',
  dataEncerramento: null, departamentoId: FIN.id, arquivoId: 'a1', arquivo: { id: 'a1', codigo: 'FIN-2026-001', nome: 'Contratos' },
  nivelAcesso: 'RESTRITO', classeId: null, documentsCount: 2, acoes: ACOES_NO_DOSSIE, ...DATAS,
};

const api = jest.mocked(apiClient);
const replace = jest.fn();
const replaceState = jest.spyOn(window.history, 'replaceState').mockImplementation(() => undefined);
let respostas: Record<string, unknown>;
const pagina = (...itens: unknown[]) => ({ data: itens, total: itens.length, page: 1, limit: 20 });

interface Usuario {
  readonly modoUso?: 'RED' | 'GED';
  readonly permissoes?: readonly PermissaoDoDepartamento[];
  readonly departamentoAtivo?: typeof FIN | null;
  /** Os outros departamentos em que tem perfil. */
  readonly outros?: readonly (typeof FIN)[];
}

const TELAS = {
  acervo: { path: '/documents', tela: <DocumentsPageClient /> },
  arquivos: { path: '/documents/arquivos', tela: <ArquivosPageClient /> },
};

function abrir(
  nome: keyof typeof TELAS,
  search = '',
  { modoUso = 'GED', permissoes = ['GERENCIAR_ARQUIVOS', 'GERENCIAR_DOSSIES'], departamentoAtivo = FIN, outros = [RH] }: Usuario = {},
) {
  jest.mocked(usePathname).mockReturnValue(TELAS[nome].path);
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams(search));
  (useSession as jest.Mock).mockReturnValue({
    data: {
      user: {
        id: 'u1', accessToken: 't', modoUso, departamentoAtivo,
      },
    },
    status: 'authenticated',
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>{TELAS[nome].tela}</QueryClientProvider>,
    comPerfil(perfilCom([{ ...FIN, permissoes }, ...outros])),
  );
}

/** Filtros da última consulta a um recurso. */
function consulta(recurso: string): Record<string, string> {
  const urls = api.get.mock.calls.map(([path]) => new URL(path, 'http://ged.local'));
  return Object.fromEntries(urls.filter(({ pathname }) => pathname === recurso).at(-1)?.searchParams ?? []);
}

const indicador = (lista: string, nome: string) =>
  within(screen.getByRole('region', { name: `Indicadores dos ${lista}` })).getByRole('link', {
    name: new RegExp(`^${nome}`),
  });
const colunas = () => screen.getAllByRole('columnheader').map((th) => th.textContent);
const rotulosDosFiltros = () =>
  [...screen.getByRole('group', { name: 'Filtros' }).querySelectorAll('label')].map((label) => label.textContent);

async function acoesDe(nome: string): Promise<(string | null)[]> {
  fireEvent.click(await screen.findByRole('button', { name: `Ações de ${nome}` }));
  return screen.getAllByRole('menuitem').map((item) => item.getAttribute('aria-label') ?? item.textContent);
}

beforeEach(() => {
  jest.resetAllMocks();
  Element.prototype.scrollIntoView = jest.fn();
  (useRouter as jest.Mock).mockReturnValue({ push: jest.fn(), replace });
  respostas = {
    '/arquivos': pagina(ARQUIVO),
    '/arquivos/a1': ARQUIVO,
    '/arquivos/indicadores': { total: 45, abertos: 38, encerrados: 7, confidenciais: 12 },
    '/dossies': pagina(DOSSIE),
    '/dossies/indicadores': { total: 33, abertos: 30, encerrados: 3, usaClasse: false },
    '/enderecamentos': LOCAIS,
    '/classes': [CLASSE],
    '/departments': [FIN, RH],
  };
  api.get.mockImplementation((path) => {
    const resposta = respostas[new URL(path, 'http://ged.local').pathname] ?? pagina();
    return resposta instanceof Error ? Promise.reject(resposta) : Promise.resolve(resposta);
  });
});

describe('Arquivos, iguais no Acervo e na tela Arquivos', () => {
  const ambas = ['acervo', 'arquivos'] as const;

  it('têm as mesmas colunas e os mesmos filtros', async () => {
    const vistas: unknown[] = [];
    for (const nome of ambas) {
      const { unmount } = abrir(nome);
      await screen.findByRole('link', { name: 'Contratos' });
      vistas.push([colunas(), rotulosDosFiltros()]);
      unmount();
    }
    expect(vistas[0]).toEqual([
      ['Nome', 'Departamento', 'Localização', 'Nível de acesso', 'Status', 'Dossiês', 'Ações'],
      ['Status', 'Nível de acesso', 'Localização', 'Ano'],
    ]);
    expect(vistas[1]).toEqual(vistas[0]);
  });

  it.each(ambas)('%s: lista e totais recebem os mesmos filtros', async (nome) => {
    abrir(nome, `q=sede&status=ABERTO&conf=CONFIDENCIAIS&ano=2025&local=${uuid(3)}&page=2`);
    await screen.findByRole('link', { name: 'Contratos' });
    const filtros = {
      departamentoId: FIN.id, enderecamentoId: uuid(3), status: 'ABERTO', ano: '2025',
      nivelAcesso: 'RESTRITO,SIGILOSO', search: 'sede',
    };
    expect(consulta('/arquivos')).toEqual({ ...filtros, page: '2', limit: '20' });
    expect(consulta('/arquivos/indicadores')).toEqual(filtros);
    expect(screen.getByRole('button', { name: 'Localização' })).toHaveTextContent('Sede');
    expect(screen.getByRole('button', { name: 'Ano' })).toHaveTextContent('2025');
  });

  it.each(ambas)('%s: os indicadores são os totais da API, e cada um filtra a lista', async (nome) => {
    abrir(nome, 'status=ABERTO&ano=2025&page=2');
    const { path } = TELAS[nome];
    await waitFor(() => expect(indicador('arquivos', 'Total')).toHaveTextContent('45'));
    expect(indicador('arquivos', 'Total')).toHaveAttribute('href', `${path}?ano=2025`);
    expect(indicador('arquivos', 'Abertos')).toHaveTextContent('38');
    expect(indicador('arquivos', 'Abertos')).toHaveAttribute('aria-current', 'true');
    expect(indicador('arquivos', 'Encerrados')).toHaveTextContent('7');
    expect(indicador('arquivos', 'Encerrados')).toHaveAttribute('href', `${path}?status=ENCERRADO&ano=2025`);
    expect(indicador('arquivos', 'Confidenciais')).toHaveTextContent('12');
    expect(indicador('arquivos', 'Confidenciais')).toHaveAttribute(
      'href',
      `${path}?status=ABERTO&ano=2025&conf=CONFIDENCIAIS`,
    );
  });

  it.each(ambas)('%s: abrir um Arquivo leva ao Acervo dentro dele, com os filtros para a volta', async (nome) => {
    abrir(nome, 'status=ABERTO&page=2');
    expect(await screen.findByRole('link', { name: 'Contratos' })).toHaveAttribute(
      'href',
      '/documents?status=ABERTO&arquivo=a1',
    );
  });

  it.each(ambas)('%s: a localização é o caminho do local, "Digital" ou "Sem local"', async (nome) => {
    respostas['/arquivos'] = pagina(
      ARQUIVO,
      { ...ARQUIVO, id: 'a2', nome: 'Digitais', suporte: 'DIGITAL', enderecamentoId: null },
      { ...ARQUIVO, id: 'a3', nome: 'Soltos', enderecamentoId: null },
    );
    abrir(nome);
    const linha = async (arquivo: string) => (await screen.findByRole('link', { name: arquivo })).closest('tr');
    await waitFor(async () => expect(await linha('Contratos')).toHaveTextContent('Sede / Caixa 7'));
    expect(await linha('Digitais')).toHaveTextContent('Digital');
    expect(await linha('Soltos')).toHaveTextContent('Sem local');
  });

  it.each(ambas)('%s: Remover fica desabilitado, com o motivo, quando há Dossiês', async (nome) => {
    respostas['/arquivos'] = pagina(
      { ...ARQUIVO, dossiesCount: 3, temDossies: true },
      { ...ARQUIVO, id: 'a2', nome: 'De outro setor', dossiesCount: 0, temDossies: true },
      { ...ARQUIVO, id: 'a3', nome: 'Vazio' },
    );
    abrir(nome);
    const casos = [
      ['Contratos', /tem Dossiês.*antes/],
      ['De outro setor', /Dossiês de outro departamento\. .*antes/],
    ] as const;
    for (const [arquivo, motivo] of casos) {
      expect(await acoesDe(arquivo)).toEqual(['Abrir', 'Editar', 'Encerrar', 'Remover']);
      const remover = screen.getByRole('menuitem', { name: 'Remover' });
      expect(remover).toHaveAttribute('aria-disabled', 'true');
      expect(remover).toHaveAccessibleDescription(motivo);
      fireEvent.click(remover);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: `Ações de ${arquivo}` }));
    }

    await acoesDe('Vazio');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remover' }));
    expect(screen.getByRole('dialog', { name: 'Remover arquivo?' })).toBeInTheDocument();
  });

  it.each(ambas)('%s: sem permissão para gerir, só abre', async (nome) => {
    respostas['/arquivos'] = pagina({ ...ARQUIVO, acoes: [] });
    abrir(nome, '', { permissoes: [] });
    expect(await screen.findByRole('link', { name: 'Abrir: Contratos' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Novo Arquivo|^Ações de/ })).not.toBeInTheDocument();
  });
});

// O menu segue o que a API diz de cada item, e não o Departamento ativo.
describe('O menu de cada item', () => {
  it.each([
    [['GERENCIAR_ARQUIVOS', 'REMOVER'], ['Abrir', 'Editar', 'Encerrar', 'Remover']],
    // De um departamento adicional: gerencia, mas não remove.
    [['GERENCIAR_ARQUIVOS'], ['Abrir', 'Editar', 'Encerrar']],
    // Editar abre só com o Nível de acesso.
    [['GERENCIAR_NIVEL_ACESSO'], ['Abrir', 'Editar']],
  ])('should follow the acoes %j of an Arquivo, whatever the Departamento ativo allows', async (acoes, menu) => {
    respostas['/arquivos'] = pagina({ ...ARQUIVO, acoes });
    abrir('arquivos', '', { permissoes: [] });
    expect(await acoesDe('Contratos')).toEqual(menu);
  });

  it.each([
    [['GERENCIAR_DOSSIES'], ['Abrir', 'Editar', 'Encerrar', 'Remover']],
    [['CLASSIFICAR'], ['Abrir', 'Editar']],
    [['GERENCIAR_NIVEL_ACESSO'], ['Abrir', 'Editar']],
  ])('should follow the acoes %j of a Dossiê, whatever the Departamento ativo allows', async (acoes, menu) => {
    respostas['/dossies'] = pagina({ ...DOSSIE, acoes });
    abrir('acervo', 'view=dossies', { permissoes: [] });
    expect(await acoesDe('Processo 1')).toEqual(menu);
  });

  it('should offer Classificar only in the Dossiês avulsos sem Classe the person may classify', async () => {
    const avulso = { ...DOSSIE, arquivoId: null, arquivo: null };
    respostas['/dossies'] = pagina(
      { ...avulso, acoes: ['CLASSIFICAR'] },
      { ...avulso, id: 'd2', nome: 'Processo 2', acoes: ['GERENCIAR_DOSSIES'] },
    );
    abrir('acervo', 'view=dossies', { permissoes: ['CLASSIFICAR'] });
    const linha = async (nome: string) => (await screen.findByRole('link', { name: nome })).closest('tr');
    expect(await linha('Processo 1')).toHaveTextContent('Classificar');
    expect(await linha('Processo 2')).not.toHaveTextContent('Classificar');
  });
});

describe('Dentro de um Arquivo, no Acervo', () => {
  it('mostra tudo o que o antigo detalhe mostrava', async () => {
    abrir('acervo', 'arquivo=a1');
    const dados = await screen.findByRole('region', { name: 'Dados do arquivo' });
    await waitFor(() => expect(dados).toHaveTextContent('Sede / Caixa 7'));
    const campos = [...dados.querySelectorAll('dt')].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
    expect(campos).toEqual([
      ['Departamento (dono)', 'Financeiro'],
      ['Departamentos adicionais', 'Recursos HumanosEdição'],
      ['Localização física', 'Sede / Caixa 7'],
      ['Suporte', 'Físico'],
      ['Responsável', 'Maria'],
      ['Dossiês', '0'],
      ['Data de abertura', '02/01/2026'],
      ['Encerrado em', '—'],
      ['Criado em', '02/01/2026'],
      ['Atualizado em', '03/02/2026'],
    ]);
    for (const texto of ['Contratos da sede', 'Aberto', 'Restrito']) expect(dados).toHaveTextContent(texto);
    expect(screen.getByRole('heading', { name: 'FIN-2026-001 — Contratos' })).toBeInTheDocument();
  });

  it('should ask for the count of the Departamento ativo, as the list does, when an Arquivo is open', async () => {
    respostas['/arquivos/a1'] = { ...ARQUIVO, dossiesCount: 1, temDossies: true };
    abrir('acervo', 'arquivo=a1');
    await screen.findByRole('link', { name: 'Processo 1' });
    expect(consulta('/arquivos/a1')).toEqual({ departamentoId: FIN.id });
    expect(consulta('/dossies')).toMatchObject({ departamentoId: FIN.id, arquivoId: 'a1' });
  });

  it.each([
    ['ABERTO', ['Editar', 'Encerrar', 'Remover']],
    ['ENCERRADO', ['Reabrir', 'Remover']],
  ])('%s: oferece os mesmos atos do antigo detalhe', async (status, atos) => {
    respostas['/arquivos/a1'] = { ...ARQUIVO, status };
    abrir('acervo', 'arquivo=a1');
    expect(await acoesDe('Contratos')).toEqual(atos);
  });

  it('lista os Dossiês dele, sem os filtros da lista de onde se veio, e permite vincular e gerir', async () => {
    abrir('acervo', `arquivo=a1&status=ENCERRADO&classe=${CLASSE.id}&qArquivo=proc`);
    expect(await screen.findByRole('link', { name: 'Processo 1' })).toHaveAttribute(
      'href',
      `/documents?arquivo=a1&status=ENCERRADO&classe=${CLASSE.id}&qArquivo=proc&dossie=d1`,
    );
    expect(consulta('/dossies')).toEqual({
      departamentoId: FIN.id, arquivoId: 'a1', search: 'proc', page: '1', limit: '20',
    });
    expect(screen.getByText('Primeiro processo')).toBeInTheDocument();
    expect(await acoesDe('Processo 1')).toEqual(['Abrir', 'Editar', 'Encerrar', 'Remover']);
    fireEvent.click(screen.getByRole('button', { name: 'Vincular dossiê' }));
    expect(screen.getByRole('dialog', { name: 'Novo Dossiê' })).toBeInTheDocument();
  });

  it('sem permissão, só consulta', async () => {
    respostas['/arquivos/a1'] = { ...ARQUIVO, acoes: [] };
    respostas['/dossies'] = pagina({ ...DOSSIE, acoes: [] });
    abrir('acervo', 'arquivo=a1', { permissoes: [] });
    expect(await screen.findByRole('link', { name: 'Abrir: Processo 1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Ações de|Vincular/ })).not.toBeInTheDocument();
  });

  it('compartilhado, diz que os Dossiês ficam com o dono, sem dizer quantos nem se há', async () => {
    const doRh = {
      ...ARQUIVO, departamentoId: RH.id, departamentoNome: RH.nome, acoes: [],
      departamentosAdicionais: [{ departamentoId: FIN.id, nome: FIN.nome, tipo: 'LEITURA' }],
    };
    for (const [temDossies, busca] of [[true, ''], [false, ''], [true, '&qArquivo=proc']] as const) {
      respostas['/arquivos/a1'] = { ...doRh, temDossies };
      respostas['/dossies'] = pagina();
      const { unmount } = abrir('acervo', `arquivo=a1${busca}`, { outros: [] });
      const secao = (await screen.findByRole('heading', { name: 'Dossiês deste arquivo' })).closest('section');
      expect(await screen.findByText('Os dossiês deste arquivo ficam com Recursos Humanos, o departamento dono.')).toBeInTheDocument();
      expect(secao).not.toHaveTextContent(/Nenhum|\d/);
      expect(within(screen.getByRole('region', { name: 'Dados do arquivo' })).queryByText('Dossiês')).toBeNull();
      unmount();
    }
  });

  it('compartilhado, mostra os Dossiês a quem também tem perfil no departamento dono', async () => {
    respostas['/arquivos/a1'] = {
      ...ARQUIVO, departamentoId: RH.id, departamentoNome: RH.nome,
      departamentosAdicionais: [{ departamentoId: FIN.id, nome: FIN.nome, tipo: 'LEITURA' }],
    };
    respostas['/dossies'] = pagina();
    respostas['/dossies/do-arquivo/a1'] = pagina({ ...DOSSIE, nome: 'Admissão', departamentoId: RH.id, acoes: [] });
    abrir('acervo', 'arquivo=a1');
    expect(await screen.findByRole('link', { name: 'Abrir: Admissão' })).toBeInTheDocument();
    expect(screen.getByText('Este arquivo é de outro departamento: Recursos Humanos.')).toBeInTheDocument();
    expect(screen.queryByText(/ficam com/)).not.toBeInTheDocument();
  });

  it('de outro departamento, mostra os dados, os atos e os Dossiês dele, com o aviso acima', async () => {
    respostas['/arquivos/a1'] = {
      ...ARQUIVO, departamentoId: RH.id, departamentoNome: RH.nome, departamentosAdicionais: [],
    };
    respostas['/dossies/do-arquivo/a1'] = pagina(
      { ...DOSSIE, nome: 'Só para ver', departamentoId: RH.id, acoes: [] },
      { ...DOSSIE, id: 'd2', nome: 'Admissão', departamentoId: RH.id, acoes: ['GERENCIAR_DOSSIES'] },
    );
    abrir('acervo', 'arquivo=a1');
    const aviso = await screen.findByText('Este arquivo é de outro departamento: Recursos Humanos.');
    const tabela = await screen.findByRole('table', { name: 'Dossiês do arquivo' });
    expect(aviso.compareDocumentPosition(tabela)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(await screen.findByRole('link', { name: 'Abrir: Só para ver' })).toBeInTheDocument();
    expect(await acoesDe('Admissão')).toEqual(['Abrir', 'Editar', 'Encerrar', 'Remover']);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    // O número seria o do Departamento ativo, e aqui não há lista dele.
    expect(within(screen.getByRole('region', { name: 'Dados do arquivo' })).queryByText('Dossiês')).toBeNull();
    expect(await acoesDe('Contratos')).toEqual(['Editar', 'Encerrar', 'Remover']);
    expect(screen.queryByRole('button', { name: 'Vincular dossiê' })).not.toBeInTheDocument();
  });

  it('de outro departamento, um Dossiê abre os Documentos dele, cada um com as suas ações', async () => {
    const documento = {
      id: 'x1', nome: 'Ficha', numeroProtocolo: '2026/000001', descricao: null, departamentoId: RH.id, dossieId: 'd1', dossie: null,
      classeId: null, classe: null, nivelAcesso: 'RESTRITO', fase: 'CORRENTE', situacao: null, validade: null, vencido: false,
      arquivoNome: 'ficha.pdf', arquivoTamanho: 8, exclusaoPendente: null, compartilhadoPor: null, acoes: [], ...DATAS,
    };
    respostas['/dossies/d1'] = { ...DOSSIE, departamentoId: RH.id, acoes: [] };
    respostas['/documents/do-dossie/d1'] = pagina(documento, {
      ...documento, id: 'x2', nome: 'Exame', acoes: ['BAIXAR', 'EXCLUIR'],
    });
    abrir('acervo', 'dossie=d1', { permissoes: ['PROTOCOLAR', 'EDITAR_DOCUMENTOS', 'CLASSIFICAR', 'EXCLUIR'] });

    expect(await screen.findByText('Este dossiê é de outro departamento: Recursos Humanos.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Abrir: Ficha' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Ações de Ficha|Classificar/ })).not.toBeInTheDocument();
    expect(await acoesDe('Exame')).toEqual(['Abrir', 'Baixar', 'Pedir exclusão']);
  });

  it('de um departamento inativo, avisa e lista o que ele guarda pelo próprio arquivo', async () => {
    respostas['/arquivos/a1'] = {
      ...ARQUIVO, departamentoId: RH.id, departamentoNome: RH.nome, departamentosAdicionais: [],
      departamentoInativo: true, acoes: [],
    };
    respostas['/dossies/do-arquivo/a1'] = pagina();
    abrir('acervo', 'arquivo=a1');

    expect(await screen.findByText(/departamento inativo: Recursos Humanos/)).toBeInTheDocument();
    expect(await screen.findByText('Nenhum dossiê neste arquivo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vincular dossiê' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Dossiês' })).toBeInTheDocument();
  });

  it('de um departamento inativo, sem outro em que trabalhar, não oferece as listas', async () => {
    respostas['/arquivos/a1'] = {
      ...ARQUIVO, departamentoId: RH.id, departamentoNome: RH.nome, departamentosAdicionais: [],
      departamentoInativo: true, acoes: [],
    };
    respostas['/dossies/do-arquivo/a1'] = pagina();
    abrir('acervo', 'arquivo=a1', { departamentoAtivo: null });

    expect(await screen.findByText('Nenhum dossiê neste arquivo.')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Dossiês' })).not.toBeInTheDocument();
    expect(api.get.mock.calls.map(([path]) => path).filter((path) => path.includes('departamentoId'))).toEqual([]);
  });

  it.each([
    [404, 'Arquivo não encontrado.'],
    [500, 'Erro ao carregar o arquivo.'],
  ])('erro %s: diz o que houve, sem listar nada', async (statusCode, mensagem) => {
    respostas['/arquivos/a1'] = new ApiError('x', statusCode, 'X');
    abrir('acervo', 'arquivo=a1');
    expect(await screen.findByText(mensagem)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('remover o último Dossiê libera a remoção do Arquivo', async () => {
    respostas['/arquivos/a1'] = { ...ARQUIVO, dossiesCount: 1, temDossies: true };
    api.delete.mockImplementation(() => {
      respostas['/arquivos/a1'] = ARQUIVO;
      respostas['/dossies'] = pagina();
      return Promise.resolve(undefined);
    });
    abrir('acervo', 'arquivo=a1');
    await acoesDe('Processo 1');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remover' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }));
    expect(await screen.findByText('Nenhum dossiê vinculado a este arquivo.')).toBeInTheDocument();
    await acoesDe('Contratos');
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Remover' })).not.toHaveAttribute('aria-disabled'));
  });

  it('volta à lista depois de remover o Arquivo', async () => {
    api.delete.mockResolvedValue(undefined);
    abrir('acervo', 'status=ABERTO&arquivo=a1');
    await acoesDe('Contratos');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remover' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(replaceState).toHaveBeenCalledWith(null, '', '/documents?status=ABERTO'));
    expect(api.delete).toHaveBeenCalledWith('/arquivos/a1', expect.anything());
  });
});

describe('Dossiês', () => {
  it('no GED mostram a Classe, e filtram por Arquivo, Classe e Status', async () => {
    respostas['/arquivos'] = pagina({ ...ARQUIVO, id: uuid(6) });
    respostas['/dossies'] = pagina({ ...DOSSIE, classeId: CLASSE.id });
    abrir('acervo', `view=dossies&filtroArquivo=${uuid(6)}&classe=${CLASSE.id}&status=ABERTO&q=proc`);
    const linha = (await screen.findByRole('link', { name: 'Processo 1' })).closest('tr');
    expect(colunas()).toEqual(['Nome', 'Classe', 'Arquivo', 'Status', 'Documentos', 'Ações']);
    await waitFor(() => expect(linha).toHaveTextContent('010 — Pessoal'));
    expect(rotulosDosFiltros()).toEqual(['Arquivo', 'Classe', 'Status']);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Arquivo' })).toHaveTextContent('FIN-2026-001 — Contratos'),
    );
    const filtros = {
      departamentoId: FIN.id, arquivoId: uuid(6), classeId: CLASSE.id, status: 'ABERTO', search: 'proc',
    };
    expect(consulta('/dossies')).toEqual({ ...filtros, page: '1', limit: '20' });
    expect(consulta('/dossies/indicadores')).toEqual(filtros);
  });

  it('escolher um Arquivo o põe no endereço e volta à página 1', async () => {
    respostas['/arquivos'] = pagina({ ...ARQUIVO, id: uuid(6) });
    abrir('acervo', 'view=dossies&page=2');
    fireEvent.click(await screen.findByRole('button', { name: 'Arquivo' }));
    fireEvent.click(await screen.findByRole('option', { name: 'FIN-2026-001 — Contratos' }));
    expect(replaceState).toHaveBeenCalledWith(null, '', `/documents?view=dossies&filtroArquivo=${uuid(6)}`);
  });

  it('os indicadores são os totais da API', async () => {
    abrir('acervo', 'view=dossies');
    await waitFor(() => expect(indicador('dossiês', 'Total')).toHaveTextContent('33'));
    expect(indicador('dossiês', 'Abertos')).toHaveTextContent('30');
    expect(indicador('dossiês', 'Encerrados')).toHaveTextContent('3');
    expect(indicador('dossiês', 'Encerrados')).toHaveAttribute('href', '/documents?view=dossies&status=ENCERRADO');
  });

  it('dizem o Arquivo, sem revelar o que o usuário não pode abrir', async () => {
    respostas['/dossies'] = pagina(
      DOSSIE,
      { ...DOSSIE, id: 'd2', nome: 'Processo 2', arquivo: null },
      { ...DOSSIE, id: 'd3', nome: 'Processo 3', arquivoId: null, arquivo: null },
    );
    abrir('acervo', 'view=dossies');
    expect(await screen.findByRole('link', { name: 'FIN-2026-001 — Contratos' })).toHaveAttribute(
      'href',
      '/documents?view=dossies&arquivo=a1',
    );
    expect(screen.getByRole('link', { name: 'Processo 2' }).closest('tr')).toHaveTextContent('Em arquivo');
    expect(screen.getByRole('link', { name: 'Processo 3' }).closest('tr')).toHaveTextContent('Avulso');
  });

  it.each([
    [false, ['Nome', 'Arquivo', 'Status', 'Documentos', 'Ações']],
    [true, ['Nome', 'Categoria', 'Arquivo', 'Status', 'Documentos', 'Ações']],
  ])('no RED, a Categoria só existe quando usada (%s)', async (usaClasse, esperadas) => {
    respostas['/dossies/indicadores'] = { total: 1, abertos: 1, encerrados: 0, usaClasse };
    abrir('acervo', 'view=dossies', { modoUso: 'RED' });
    await screen.findByRole('link', { name: 'Processo 1' });
    await waitFor(() => expect(colunas()).toEqual(esperadas));
  });

  it('sem permissão para gerir, só abre', async () => {
    respostas['/dossies'] = pagina({ ...DOSSIE, acoes: [] });
    abrir('acervo', 'view=dossies', { permissoes: [] });
    expect(await screen.findByRole('link', { name: 'Abrir: Processo 1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Novo Dossiê|^Ações de/ })).not.toBeInTheDocument();
  });
});
