import { fireEvent, render, screen, within } from '@testing-library/react';
import type { DocumentDto } from '@/types';
import { DocumentsTable } from './documents-table';

let mockIsRed = false;
let mockPermissoes: readonly string[] = [];

jest.mock('@/hooks/use-modo-uso', () => ({
  useModoUso: () => ({ isRed: mockIsRed, isGed: !mockIsRed }),
}));

jest.mock('@/hooks/use-documents', () => ({
  useDownloadDocument: () => ({ mutate: jest.fn(), isPending: false }),
  useDeleteDocument: () => ({ mutate: jest.fn(), isPending: false }),
}));

jest.mock('@/hooks/use-explorer-params', () => ({
  useExplorerParams: () => ({ hrefFor: ({ dossie }: { dossie: string }) => `/documents?dossie=${dossie}` }),
}));

jest.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({ temNoDepartamento: (codigo: string) => mockPermissoes.includes(codigo) }),
}));

jest.mock('../excluir-documento-dialog', () => ({ ExcluirDocumentoDialog: () => null }));
jest.mock('../edit-document-classification-dialog', () => ({ EditDocumentClassificationDialog: () => null }));
jest.mock('../classificar-dialog', () => ({ ClassificarDialog: () => null }));
jest.mock('../enviar-para-avaliacao-dialog', () => ({
  EnviarParaAvaliacaoDialog: ({ documento }: { documento: { nome: string } }) => <p>{`Janela de envio: ${documento.nome}`}</p>,
}));

const CLASSE = { id: 'c1', codigo: '010', nome: 'Pessoal' };
const TODAS = ['BAIXAR', 'EDITAR_DOCUMENTOS', 'MUDAR_DEPARTAMENTO', 'EXCLUIR', 'CLASSIFICAR'] as const;

function documento(overrides: Partial<DocumentDto> = {}): DocumentDto {
  return {
    id: 'doc-1',
    nome: 'Contrato',
    descricao: null,
    validade: null,
    vencido: false,
    acoes: ['BAIXAR'],
    nivelAcesso: 'RESTRITO', fundamento: null, fundamentoTexto: null,
    departamentoId: 'dept-1',
    classeId: null,
    classe: null,
    dossieId: null,
    numeroProtocolo: '2026/000001',
    hashSha256: null,
    dataDocumento: '2026-01-01',
    origem: null,
    tipoDocumentalId: null,
    tipoDocumental: null,
    interessadoNome: null,
    interessadoDocumento: null,
    fase: 'CORRENTE',
    arquivoNome: 'contrato.pdf',
    arquivoMimeType: 'application/pdf',
    arquivoTamanho: 1024,
    isActive: true,
    destaque: false,
    exigeCadastro: false,
    departamentosAdicionais: [],
    acessoUsuarioIds: [],
    exclusaoPendente: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function renderTable(doc: DocumentDto, props: { showDossieColumn?: boolean; usaClasse?: boolean } = {}) {
  return render(<DocumentsTable label="Documentos" documents={[doc]} emptyTitle="Nenhum documento" {...props} />);
}

/** Abre o menu da linha e devolve os nomes das ações, na ordem. */
function acoes(): (string | null)[] {
  fireEvent.click(screen.getByRole('button', { name: 'Ações de Contrato' }));
  return within(screen.getByRole('menu')).getAllByRole('menuitem').map((item) => item.textContent);
}

const coluna = (nome: string) => screen.queryByRole('columnheader', { name: nome });

beforeEach(() => {
  mockIsRed = false;
  mockPermissoes = [];
});

describe('DocumentsTable — colunas', () => {
  it('mostra Classe e Fase no GED, sem Situação', () => {
    renderTable(documento({ fase: 'INTERMEDIARIA', classe: CLASSE }));
    expect(coluna('Classe')).toBeInTheDocument();
    expect(coluna('Fase')).toBeInTheDocument();
    expect(coluna('Situação')).not.toBeInTheDocument();
    expect(screen.getByText('Intermediária')).toBeInTheDocument();
  });

  it('não mostra Fase no RED, e a Classe só aparece, como Categoria, quando é usada', () => {
    mockIsRed = true;
    const { unmount } = renderTable(documento({ situacao: 'ARQUIVADO' }));
    expect(coluna('Fase')).not.toBeInTheDocument();
    expect(coluna('Classe')).not.toBeInTheDocument();
    expect(coluna('Categoria')).not.toBeInTheDocument();
    expect(screen.getByText('Arquivado')).toBeInTheDocument();
    unmount();

    renderTable(documento(), { usaClasse: true });
    expect(coluna('Categoria')).toBeInTheDocument();
    expect(screen.getByText('Sem categoria')).toBeInTheDocument();
  });

  it.each([true, false])('diz por escrito quem compartilhou o Documento, e nada no que é do departamento (RED: %s)', (red) => {
    mockIsRed = red;
    const { unmount } = renderTable(documento({ compartilhadoPor: 'Recursos Humanos' }));
    expect(screen.getByRole('row', { name: /Contrato.*Compartilhado por Recursos Humanos/ })).toBeInTheDocument();
    unmount();

    renderTable(documento({ compartilhadoPor: null }));
    expect(screen.queryByText(/Compartilhado/)).not.toBeInTheDocument();
  });

  it('mostra a Validade no dia gravado, e o selo Vencido só quando a API diz', () => {
    const { unmount } = renderTable(documento({ validade: '2026-03-01', vencido: true }));
    expect(screen.getByText('01/03/2026')).toBeInTheDocument();
    expect(screen.getByText('Vencido')).toBeInTheDocument();
    unmount();

    const outro = renderTable(documento({ validade: '2020-03-01', vencido: false }));
    expect(screen.queryByText('Vencido')).not.toBeInTheDocument();
    outro.unmount();

    renderTable(documento());
    expect(screen.getByText('Sem validade')).toBeInTheDocument();
  });

  it('leva ao Dossiê do documento', () => {
    renderTable(documento({ dossieId: 'd1', dossie: { id: 'd1', nome: 'Processo 1' } }), { showDossieColumn: true });
    expect(screen.getByRole('link', { name: 'Processo 1' })).toHaveAttribute('href', '/documents?dossie=d1');
  });

  it('marca o documento sem departamento', () => {
    renderTable(documento({ departamentoId: null }));
    expect(screen.getByText('Sem departamento')).toBeInTheDocument();
  });
});

describe('DocumentsTable — menu da linha', () => {
  it('oferece Abrir, Baixar, Editar e o pedido de exclusão, sem Mover nem Renovar', () => {
    renderTable(documento({ acoes: TODAS }));
    expect(acoes()).toEqual(['Abrir', 'Baixar', 'Editar', 'Pedir exclusão']);
  });

  it('exclui direto no RED', () => {
    mockIsRed = true;
    renderTable(documento({ acoes: TODAS }));
    expect(acoes()).toEqual(['Abrir', 'Baixar', 'Editar', 'Excluir']);
  });

  it.each([
    ['GED', false, 'Alterar classificação'],
    ['RED', true, 'Definir categoria'],
  ])('a quem só classifica, oferece mudar a Classe do avulso no %s, e nada em Dossiê', (_modo, isRed, acao) => {
    mockIsRed = isRed;
    const { unmount } = renderTable(documento({ acoes: ['BAIXAR', 'CLASSIFICAR'], classe: CLASSE }));
    expect(acoes()).toEqual(['Abrir', 'Baixar', acao]);
    unmount();

    renderTable(documento({ acoes: ['BAIXAR', 'CLASSIFICAR'], dossieId: 'd1' }));
    expect(acoes()).toEqual(['Abrir', 'Baixar']);
  });

  it('só abre e baixa o que a API só deixa baixar, mesmo com as permissões no Departamento ativo', () => {
    mockPermissoes = TODAS;
    renderTable(documento());
    expect(acoes()).toEqual(['Abrir', 'Baixar']);
    expect(screen.queryByRole('button', { name: /^Classificar/ })).not.toBeInTheDocument();
  });

  it('não oferece Baixar quando a API não permite', () => {
    mockPermissoes = ['BAIXAR'];
    renderTable(documento({ acoes: [] }));
    // Com uma ação só, a linha traz o atalho no lugar do menu.
    expect(screen.getByRole('link', { name: 'Abrir: Contrato' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Baixar|Ações/ })).not.toBeInTheDocument();
  });

  it('não oferece nova exclusão com um pedido pendente', () => {
    const exclusaoPendente = {
      solicitadaEm: '2026-12-10T12:00:00.000Z',
      solicitadaPor: 'user-1',
      motivo: 'Protocolado por erro',
    };
    renderTable(documento({ acoes: TODAS, exclusaoPendente }));
    expect(screen.getByText('Exclusão pendente')).toBeInTheDocument();
    expect(acoes()).toEqual(['Abrir', 'Baixar', 'Editar']);
  });
});

describe('DocumentsTable — pendência de Classe', () => {
  const classificar = () => screen.queryByRole('button', { name: 'Classificar: Contrato' });

  it('oferece Classificar no avulso sem Classe do GED', () => {
    renderTable(documento({ acoes: ['CLASSIFICAR'] }));
    expect(classificar()).toBeInTheDocument();
  });

  it('sem departamento, só a quem pode dá-lo a um e protocola no Departamento ativo', () => {
    const semDepartamento = documento({ departamentoId: null, acoes: TODAS });
    const { unmount } = renderTable(semDepartamento);
    expect(classificar()).not.toBeInTheDocument();
    unmount();

    mockPermissoes = ['PROTOCOLAR'];
    renderTable(semDepartamento);
    expect(classificar()).toBeInTheDocument();
  });

  it.each([
    ['já classificado', documento({ acoes: TODAS, classe: CLASSE }), false],
    ['em Dossiê', documento({ acoes: TODAS, dossieId: 'd1' }), false],
    ['fora da Fase Corrente', documento({ acoes: TODAS, fase: 'PERMANENTE' }), false],
    ['no RED', documento({ acoes: TODAS }), true],
  ])('não oferece quando está %s', (_caso, doc, isRed) => {
    mockIsRed = isRed;
    renderTable(doc, { usaClasse: true });
    expect(classificar()).not.toBeInTheDocument();
  });
});

describe('DocumentsTable — Enviar para avaliação', () => {
  const VENCIDO = { vencido: true, validade: '2026-01-01', acoes: ['BAIXAR', 'TRANSFERIR_RECOLHER'] } as const;

  it('oferece no Documento vencido, e abre a janela dele', () => {
    renderTable(documento(VENCIDO));
    expect(acoes()).toEqual(['Abrir', 'Baixar', 'Enviar para avaliação']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Enviar para avaliação' }));
    expect(screen.getByText('Janela de envio: Contrato')).toBeInTheDocument();
  });

  it.each<[string, Partial<DocumentDto>, boolean]>([
    ['no prazo', { vencido: false }, false],
    ['sem a permissão', { acoes: ['BAIXAR'] }, false],
    ['já recolhido', { fase: 'PERMANENTE' }, false],
    ['no RED', {}, true],
  ])('não oferece no Documento %s', (_caso, outros, red) => {
    mockIsRed = red;
    renderTable(documento({ ...VENCIDO, ...outros }));
    expect(acoes()).toEqual(['Abrir', 'Baixar']);
  });
});
