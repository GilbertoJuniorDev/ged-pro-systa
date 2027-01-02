import { ACOES_NO_ARQUIVO, ACOES_NO_DOSSIE } from '@ged/types';
import { cloneElement, type ReactElement } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import type { ArquivoDto, DocumentDto, DossieDto } from '@/types';
import { apiClient } from '@/lib/api-client';
import { ArquivosPageClient } from '@/app/(dashboard)/documents/arquivos/_components/arquivos-page-client';
import { EditConfidentialityDialog } from '@/app/(dashboard)/documents/[id]/_components/edit-confidentiality-dialog';
import { CadastroDownloadModal } from '@/app/(public)/portal/_components/cadastro-download-modal';
import { CreateArquivoDialog } from './create-arquivo-dialog';
import { CreateDossieDialog } from './create-dossie-dialog';
import { EditArquivoDialog } from './edit-arquivo-dialog';
import { EditDocumentClassificationDialog } from './edit-document-classification-dialog';
import { EditDossieDialog } from './edit-dossie-dialog';
import { DocumentsExplorer } from './explorer/documents-explorer';
import { item } from '../../../test/gestao-documental';
import { TransferenciaList } from './transferencia-list';
import { comPerfil, perfilCom } from '../../../test/perfil';

let busca = '';
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useParams: () => ({ id: 'a1' }),
  usePathname: () => '/documents',
  useSearchParams: () => new URLSearchParams(busca),
}));
jest.mock('@/lib/public-download', () => ({ downloadPublicFile: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/api-client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn() },
}));

const api = jest.mocked(apiClient);
const onClose = jest.fn();

const DATAS = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
const FIN = { id: 'b7f1a1de-0000-4000-8000-000000000001', nome: 'Financeiro', sigla: 'FIN', descricao: null, isActive: true, ...DATAS };
const CLASSE = { id: 'b7f1a1de-0000-4000-8000-000000000002', codigo: '010', nome: 'Pessoal', descricao: null, isActive: true, classeMaeId: null, departamentoIds: [], folha: true, ...DATAS };
const MARIA = { id: 'b7f1a1de-0000-4000-8000-000000000003', nome: 'Maria' };

const ARQUIVO: ArquivoDto = {
  id: 'a1', codigo: 'FIN-2026-001', ano: 2026, sequencia: 1, nome: 'Contratos', descricao: null, departamentoId: FIN.id, departamentoNome: FIN.nome, departamentosAdicionais: [],
  status: 'ABERTO', nivelAcesso: 'RESTRITO', suporte: 'FISICO', enderecamentoId: null,
  responsavel: MARIA, dataAbertura: '2026-01-02', dataEncerramento: null, encerradoPorId: null, dossiesCount: 0, temDossies: false, acoes: ACOES_NO_ARQUIVO, ...DATAS,
};
const DOSSIE: DossieDto = {
  id: 'd1', nome: 'Processo 1', descricao: null, status: 'ABERTO', dataAbertura: '2026-01-02', dataEncerramento: null,
  departamentoId: FIN.id, arquivoId: null, nivelAcesso: 'RESTRITO', interessadoNome: null, interessadoDocumento: null,
  classeId: CLASSE.id, temporalidadeId: null, documentsCount: 0, acoes: ACOES_NO_DOSSIE, ...DATAS,
};
const EDITA_E_CLASSIFICA = ['EDITAR_DOCUMENTOS', 'MUDAR_DEPARTAMENTO', 'CLASSIFICAR'] as const;
const DOCUMENTO: DocumentDto = {
  id: 'doc-1', nome: 'Contrato', descricao: null, validade: null, vencido: false, acoes: [], nivelAcesso: 'PUBLICO', fundamento: null, fundamentoTexto: null, departamentoId: FIN.id,
  classeId: null, classe: null, temporalidadeId: null, temporalidadeVersao: null, dossieId: null,
  numeroProtocolo: '2026/000001', hashSha256: null, dataDocumento: '2026-01-01', origem: 'NATO_DIGITAL',
  tipoDocumentalId: null, tipoDocumental: null, interessadoNome: null, interessadoDocumento: null, fase: 'CORRENTE',
  faseDesde: '2026-01-01', arquivoNome: 'c.pdf', arquivoMimeType: 'application/pdf', arquivoTamanho: 10, isActive: true,
  vencimentoCorrente: null, vencimentoIntermediario: null, aptoTransferencia: false, aguardandoDestinacao: false,
  destaque: false, exigeCadastro: false, departamentosAdicionais: [], acessoUsuarioIds: [], exclusaoPendente: null, ...DATAS,
};

const preencher = (rotulo: RegExp, valor: string) =>
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
const escolher = (botao: string, opcao: string) => {
  fireEvent.click(screen.getByRole('button', { name: botao }));
  fireEvent.click(screen.getByRole('option', { name: opcao }));
};
const clicar = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }));
const nomear = () => preencher(/^Nome/, 'Valor novo');

interface Caso {
  readonly nome: string;
  readonly janela: ReactElement;
  readonly titulo: string;
  /** Muda um campo; `desfazer`, quando dá, volta ao que estava. */
  readonly mudar: () => void;
  readonly desfazer?: () => void;
  /** Continua na tela depois de uma falha de envio. */
  readonly digitado: () => void;
  readonly completar?: () => void;
  readonly enviar: string;
  readonly metodo: 'post' | 'patch';
  readonly caminho: string;
  readonly payload: Record<string, unknown>;
}

const nomeDigitado = () => expect(screen.getByLabelText(/^Nome/)).toHaveValue('Valor novo');

const CASOS: readonly Caso[] = [
  {
    nome: 'novo Arquivo',
    janela: <CreateArquivoDialog onClose={onClose} />,
    titulo: 'Novo Arquivo',
    mudar: nomear,
    desfazer: () => preencher(/^Nome/, ''),
    digitado: nomeDigitado,
    enviar: 'Criar Arquivo',
    metodo: 'post',
    caminho: '/arquivos',
    payload: {
      nome: 'Valor novo', descricao: null, enderecamentoId: null, suporte: 'FISICO', responsavelId: MARIA.id,
      dataAbertura: '2026-06-15', departamentoId: FIN.id, departamentosAdicionais: [], nivelAcesso: undefined,
    },
  },
  {
    nome: 'editar Arquivo',
    janela: <EditArquivoDialog arquivo={ARQUIVO} onClose={onClose} />,
    titulo: 'Editar Arquivo FIN-2026-001',
    mudar: nomear,
    desfazer: () => preencher(/^Nome/, 'Contratos'),
    digitado: nomeDigitado,
    enviar: 'Salvar',
    metodo: 'patch',
    caminho: '/arquivos/a1',
    payload: {
      nome: 'Valor novo', descricao: null, enderecamentoId: null, suporte: 'FISICO', dataAbertura: '2026-01-02',
      departamentosAdicionais: [], nivelAcesso: 'RESTRITO',
    },
  },
  {
    nome: 'editar a Guarda do Arquivo',
    janela: <EditArquivoDialog arquivo={ARQUIVO} onClose={onClose} />,
    titulo: 'Editar Arquivo FIN-2026-001',
    mudar: () => escolher('Responsável', 'Sem responsável'),
    desfazer: () => escolher('Responsável', 'Maria'),
    digitado: () => expect(screen.getByRole('button', { name: 'Responsável' })).toHaveTextContent('Sem responsável'),
    enviar: 'Salvar',
    metodo: 'patch',
    caminho: '/arquivos/a1',
    payload: {
      nome: 'Contratos', descricao: null, enderecamentoId: null, suporte: 'FISICO', responsavelId: null,
      dataAbertura: '2026-01-02', departamentosAdicionais: [], nivelAcesso: 'RESTRITO',
    },
  },
  {
    nome: 'novo Dossiê',
    janela: <CreateDossieDialog onClose={onClose} />,
    titulo: 'Novo Dossiê',
    mudar: nomear,
    desfazer: () => preencher(/^Nome/, ''),
    digitado: nomeDigitado,
    completar: () => escolher('Classe', '010 — Pessoal'),
    enviar: 'Criar Dossiê',
    metodo: 'post',
    caminho: '/dossies',
    payload: {
      nome: 'Valor novo', descricao: null, departamentoId: FIN.id, arquivoId: null, classeId: CLASSE.id,
      nivelAcesso: undefined, interessadoNome: undefined, interessadoDocumento: undefined,
    },
  },
  {
    nome: 'editar Dossiê',
    janela: <EditDossieDialog dossie={DOSSIE} onClose={onClose} />,
    titulo: 'Editar Dossiê',
    mudar: nomear,
    desfazer: () => preencher(/^Nome/, 'Processo 1'),
    digitado: nomeDigitado,
    enviar: 'Salvar',
    metodo: 'patch',
    caminho: '/dossies/d1',
    payload: {
      nome: 'Valor novo', descricao: null, arquivoId: null, classeId: undefined, nivelAcesso: 'RESTRITO',
      interessadoNome: null, interessadoDocumento: null,
    },
  },
  {
    nome: 'classificação do Documento',
    janela: <EditDocumentClassificationDialog document={{ ...DOCUMENTO, acoes: EDITA_E_CLASSIFICA }} onClose={onClose} />,
    titulo: 'Alterar classificação',
    mudar: () => escolher('Classe', '010 — Pessoal'),
    digitado: () => expect(screen.getByRole('button', { name: 'Classe' })).toHaveTextContent('010 — Pessoal'),
    enviar: 'Salvar',
    metodo: 'patch',
    caminho: '/documents/doc-1',
    payload: { classeId: CLASSE.id },
  },
  {
    nome: 'Nível de acesso do Documento',
    janela: <EditConfidentialityDialog document={{ ...DOCUMENTO, acoes: ['GERENCIAR_NIVEL_ACESSO'] }} onClose={onClose} />,
    titulo: 'Alterar nível de acesso',
    mudar: () => fireEvent.click(screen.getByLabelText(/destaque/)),
    desfazer: () => fireEvent.click(screen.getByLabelText(/destaque/)),
    digitado: () => expect(screen.getByLabelText(/destaque/)).toBeChecked(),
    enviar: 'Salvar',
    metodo: 'patch',
    caminho: '/documents/doc-1',
    payload: { nivelAcesso: 'PUBLICO', departamentosAdicionais: [], accessUserIds: [], exigeCadastro: false, destaque: true },
  },
  {
    nome: 'cadastro do Portal',
    janela: (
      <CadastroDownloadModal
        document={{ id: 'doc-1', nome: 'Edital', descricao: null, arquivoNome: 'e.pdf', arquivoMimeType: 'application/pdf', arquivoTamanho: 10, classe: null, destaque: false, exigeCadastro: true, createdAt: DATAS.createdAt }}
        onClose={onClose}
      />
    ),
    titulo: 'Cadastro para download',
    mudar: nomear,
    desfazer: () => preencher(/^Nome/, ''),
    digitado: nomeDigitado,
    completar: () => {
      preencher(/^E-mail/, 'maria@exemplo.com');
      preencher(/^CPF ou CNPJ/, '529.982.247-25');
    },
    enviar: 'Cadastrar e baixar',
    metodo: 'post',
    caminho: '/public/documents/doc-1/acesso',
    payload: { nome: 'Valor novo', email: 'maria@exemplo.com', documento: '52998224725', tipoDocumento: 'CPF' },
  },
];

const aviso = () => screen.queryByRole('dialog', { name: 'Descartar alterações?' });
const esc = () => fireEvent.keyDown(document.body, { key: 'Escape' });

function entrar(user: Record<string, unknown>): void {
  jest.mocked(useSession as jest.Mock).mockReturnValue({ data: { user }, status: 'authenticated' });
}
const USUARIO = { id: MARIA.id, superAdmin: true, accessToken: 'token', departamentoAtivo: FIN };

const naApp = (client: QueryClient, elemento: ReactElement) => (
  <QueryClientProvider client={client}>{elemento}</QueryClientProvider>
);

async function abrir(elemento: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { rerender } = render(naApp(client, elemento), comPerfil(perfilCom([FIN])));
  // As opções chegam depois da janela: não podem marcá-la como alterada.
  await waitFor(() => expect(client.isFetching()).toBe(0));
  return (proximo: ReactElement) => rerender(naApp(client, proximo));
}

beforeEach(() => {
  busca = '';
  jest.useFakeTimers({ now: new Date('2026-06-15T15:00:00Z'), advanceTimers: true });
  jest.resetAllMocks();
  window.localStorage.clear();
  Element.prototype.scrollIntoView = jest.fn();
  jest.mocked(jest.requireMock<{ downloadPublicFile: jest.Mock }>('@/lib/public-download').downloadPublicFile).mockResolvedValue(undefined);
  entrar(USUARIO);
  api.get.mockImplementation(async (caminho: string) => {
    if (caminho === '/departments') return [FIN];
    if (caminho === '/classes') return [CLASSE];
    if (caminho === '/arquivos/responsaveis') return [MARIA];
    return caminho.includes('?') ? { data: [], total: 0, page: 1, limit: 100 } : [];
  });
});

afterEach(() => jest.useRealTimers());

describe.each(CASOS)('janela do Acervo e do Portal: $nome', (caso) => {
  it('should close without asking when nothing changed', async () => {
    await abrir(caso.janela);
    expect(screen.getByRole('dialog', { name: caso.titulo })).toBeInTheDocument();
    esc();
    expect(aviso()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('should ask before discarding a change, but not after it is undone', async () => {
    await abrir(caso.janela);
    caso.mudar();
    esc();
    expect(aviso()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    clicar('Continuar editando');
    caso.digitado();

    if (!caso.desfazer) return;
    caso.desfazer();
    esc();
    expect(aviso()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('should keep what was typed when the request fails, then save and close without asking', async () => {
    api[caso.metodo].mockRejectedValueOnce(new Error('Falha simulada')).mockResolvedValueOnce({});
    await abrir(caso.janela);
    caso.mudar();
    caso.completar?.();

    clicar(caso.enviar);
    await waitFor(() => expect(api[caso.metodo]).toHaveBeenCalledTimes(1));
    expect(api[caso.metodo].mock.calls[0]?.slice(0, 2)).toEqual([caso.caminho, caso.payload]);
    await waitFor(() => expect(screen.getByRole('button', { name: caso.enviar })).toBeEnabled());
    expect(onClose).not.toHaveBeenCalled();
    caso.digitado();

    clicar(caso.enviar);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(aviso()).not.toBeInTheDocument();
  });
});

it.each([
  ['Arquivo', <CreateArquivoDialog key="a" onClose={onClose} />],
  ['Dossiê', <CreateDossieDialog key="d" onClose={onClose} />],
])('should not count as a change the department that arrives after the window opens: novo %s', async (_, elemento) => {
  entrar({ ...USUARIO, departamentoAtivo: null });
  const atualizar = await abrir(elemento);
  entrar(USUARIO);
  atualizar(cloneElement(elemento));
  nomear();
  preencher(/^Nome/, '');
  esc();
  expect(aviso()).not.toBeInTheDocument();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('should keep the typed values when the Arquivo is refreshed behind the window', async () => {
  const atualizar = await abrir(<EditArquivoDialog arquivo={ARQUIVO} onClose={onClose} />);
  nomear();
  atualizar(<EditArquivoDialog arquivo={{ ...ARQUIVO, dossiesCount: 3 }} onClose={onClose} />);
  nomeDigitado();
});

it('should keep the Classe, and suggest the active departamento, for a Documento without one', async () => {
  const semDepartamento = { ...DOCUMENTO, departamentoId: null, acoes: EDITA_E_CLASSIFICA };
  const atualizar = await abrir(<EditDocumentClassificationDialog document={semDepartamento} onClose={onClose} />);
  expect(screen.getByRole('button', { name: 'Departamento' })).toHaveTextContent('Financeiro');
  escolher('Classe', '010 — Pessoal');
  atualizar(<EditDocumentClassificationDialog document={{ ...semDepartamento }} onClose={onClose} />);
  expect(screen.getByRole('button', { name: 'Classe' })).toHaveTextContent('010 — Pessoal');
});

const pagina = (item: unknown) => ({ data: [item], total: 1, page: 1, limit: 20 });

describe.each([
  { nome: 'Dossiê', tela: <DocumentsExplorer />, url: 'view=dossies', item: 'Processo 1', caminho: '/dossies/d1/reabrir' },
  { nome: 'Arquivo, na lista de Arquivos', tela: <ArquivosPageClient />, url: '', item: 'Contratos', caminho: '/arquivos/a1/reabrir' },
  { nome: 'Arquivo, no Acervo', tela: <DocumentsExplorer />, url: '', item: 'Contratos', caminho: '/arquivos/a1/reabrir' },
  { nome: 'Arquivo, dentro dele', tela: <DocumentsExplorer />, url: 'arquivo=a1', item: 'Contratos', caminho: '/arquivos/a1/reabrir' },
])('reabrir $nome', ({ tela, url, item, caminho }) => {
  it('should keep the typed reason when the request fails, and close when it works', async () => {
    busca = url;
    const encerrado = { ...ARQUIVO, status: 'ENCERRADO' };
    const padrao = api.get.getMockImplementation();
    api.get.mockImplementation(async (rota: string, opcoes) => {
      if (rota.split('?')[0] === '/arquivos/a1') return encerrado;
      if (/^\/arquivos(\?|$)/.test(rota)) return pagina(encerrado);
      if (rota.startsWith('/dossies?')) return pagina({ ...DOSSIE, status: 'ENCERRADO' });
      return padrao?.(rota, opcoes);
    });
    api.patch.mockRejectedValueOnce(new Error('Falha simulada')).mockResolvedValueOnce({});
    const motivo = () => screen.queryByLabelText('Motivo da reabertura');
    const reabrir = () => {
      clicar(`Ações de ${item}`);
      fireEvent.click(screen.getByRole('menuitem', { name: 'Reabrir' }));
    };
    await abrir(tela);

    reabrir();
    esc();
    expect(motivo()).not.toBeInTheDocument();
    reabrir();
    preencher(/^Motivo/, 'Faltou documento');
    esc();
    clicar('Continuar editando');

    const enviar = () => within(screen.getByRole('dialog')).getByRole('button', { name: 'Reabrir' });
    fireEvent.click(enviar());
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    expect(api.patch.mock.calls[0]?.slice(0, 2)).toEqual([caminho, { motivo: 'Faltou documento' }]);
    await waitFor(() => expect(enviar()).toBeEnabled());
    expect(motivo()).toHaveValue('Faltou documento');

    fireEvent.click(enviar());
    await waitFor(() => expect(motivo()).not.toBeInTheDocument());
  });
});

it('should name the item to transfer, and close only when the transfer works', async () => {
  const padrao = api.get.getMockImplementation();
  api.get.mockImplementation(async (rota: string, opcoes) =>
    rota.startsWith('/atos/itens?')
      ? pagina(item('Contrato', { id: 'doc-1', tipo: 'DOCUMENTO' }))
      : rota.startsWith('/atos?')
        ? { data: [], total: 0, page: 1, limit: 10 }
        : padrao?.(rota, opcoes),
  );
  api.post
    .mockRejectedValueOnce(new Error('Falha simulada'))
    .mockResolvedValueOnce({ id: 'ato-1', tipo: 'TRANSFERENCIA', numero: '01/2026', itens: 1, documentos: 1 });
  await abrir(<TransferenciaList />);
  clicar('Transferir: Contrato');
  const confirmacao = screen.getByRole('dialog', { name: 'Transferir e gerar a guia?' });
  expect(confirmacao).toHaveAccessibleDescription(/Contrato.*não pode ser desfeito/);

  const confirmar = within(confirmacao).getByRole('button', { name: 'Transferir' });
  fireEvent.click(confirmar);
  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  expect(api.post.mock.calls[0]?.slice(0, 2)).toEqual([
    '/atos', expect.objectContaining({ itens: [{ tipo: 'DOCUMENTO', id: 'doc-1' }] }),
  ]);
  await waitFor(() => expect(confirmar).toBeEnabled());

  fireEvent.click(confirmar);
  await waitFor(() => expect(confirmacao).not.toBeInTheDocument());
});
