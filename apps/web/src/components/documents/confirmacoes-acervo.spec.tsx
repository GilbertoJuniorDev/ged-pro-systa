import { ACOES_NO_ARQUIVO, ACOES_NO_DOSSIE } from '@ged/types';
import type { ReactElement } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import { ArquivosPageClient } from '@/app/(dashboard)/documents/arquivos/_components/arquivos-page-client';
import { DocumentDetailPageClient } from '@/app/(dashboard)/documents/[id]/_components/document-detail-page-client';
import { ExclusoesPendentesPageClient } from '@/app/(dashboard)/documents/exclusoes-pendentes/_components/exclusoes-pendentes-page-client';
import { LixeiraPageClient } from '@/app/(dashboard)/documents/lixeira/_components/lixeira-page-client';
import { TiposDocumentaisAdmin } from '@/components/admin/tipos-documentais/tipos-documentais-admin';
import { DocumentsExplorer } from './explorer/documents-explorer';
import { comPerfil, perfilCom } from '../../../test/perfil';

let busca = '';
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  usePathname: () => '/documents',
  useSearchParams: () => new URLSearchParams(busca),
}));
jest.mock('@/hooks/use-modo-uso', () => ({ useModoUso: () => ({ isGed: true, isRed: false }) }));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

const api = jest.mocked(apiClient);
const DATAS = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
const ARQUIVO = {
  id: 'a1', codigo: 'FIN-2026-001', ano: 2026, nome: 'Contratos', descricao: null, departamentoId: 'dep', departamentoNome: 'Financeiro', departamentosAdicionais: [],
  status: 'ABERTO', nivelAcesso: 'RESTRITO', suporte: 'FISICO', enderecamentoId: null, responsavel: null,
  dataAbertura: '2026-01-02', dataEncerramento: null, dossiesCount: 0, temDossies: false, acoes: ACOES_NO_ARQUIVO, ...DATAS,
};
const DOSSIE = {
  id: 'd1', nome: 'Processo 1', descricao: null, status: 'ABERTO' as const, dataAbertura: '2026-01-02', dataEncerramento: null,
  departamentoId: 'dep', arquivoId: null, nivelAcesso: 'RESTRITO', interessadoNome: null, interessadoDocumento: null,
  classeId: null, temporalidadeId: null, documentsCount: 0, acoes: ACOES_NO_DOSSIE, ...DATAS,
};
const DOCUMENTO = {
  id: 'doc-1', nome: 'Contrato', descricao: null, validade: null, nivelAcesso: 'PUBLICO', departamentoId: 'dep', classeId: null,
  classe: null, dossieId: null, numeroProtocolo: '2026/000001', hashSha256: null, dataDocumento: '2026-01-01', origem: null,
  tipoDocumental: null, interessadoNome: null, interessadoDocumento: null, fase: 'CORRENTE', faseDesde: '2026-01-01',
  arquivoNome: 'c.pdf', arquivoMimeType: 'application/pdf', arquivoTamanho: 10, isActive: true, departamentosAdicionais: [],
  acessoUsuarioIds: [], acoes: ['EXCLUIR', 'GERENCIAR_LIXEIRA', 'APROVAR_EXCLUSAO'], excluidoEm: '2026-06-01T12:00:00Z',
  exclusaoPendente: { solicitadaEm: '2026-06-01T12:00:00Z', solicitadaPor: 'outro', motivo: 'Duplicado' }, ...DATAS,
};
const TIPO = { id: 't1', nome: 'Ofício', descricao: null, isActive: true, ...DATAS };

const pagina = (item: unknown) => ({ data: [item], total: 1, page: 1, limit: 20 });

function responder(rota: string): unknown {
  const caminho = rota.split('?')[0];
  if (caminho === '/arquivos/a1') return ARQUIVO;
  if (caminho === '/arquivos') return pagina(ARQUIVO);
  if (caminho === '/dossies') return pagina(DOSSIE);
  // Só quem pediu cancela; quem pediu não aprova o próprio pedido.
  if (caminho === '/documents/doc-1') {
    return { ...DOCUMENTO, exclusaoPendente: { ...DOCUMENTO.exclusaoPendente, solicitadaPor: 'eu' } };
  }
  if (caminho === '/documents/exclusoes-pendentes' || caminho === '/documents/lixeira') return pagina(DOCUMENTO);
  if (caminho === '/tipos-documentais') return [TIPO];
  return rota.includes('?') ? { data: [], total: 0, page: 1, limit: 20 } : [];
}

interface Caso {
  readonly nome: string;
  readonly tela: ReactElement;
  readonly busca?: string;
  /** Menu de ações da linha, quando o botão mora nele. */
  readonly menu?: string;
  readonly abrir: string;
  readonly titulo: string;
  readonly confirmar: string;
  readonly metodo: 'delete' | 'patch' | 'post';
  readonly caminho: string;
}

const remover = { abrir: 'Remover', confirmar: 'Remover', metodo: 'delete' } as const;
const encerrar = { abrir: 'Encerrar', confirmar: 'Encerrar', metodo: 'patch' } as const;
const removerArquivo = { ...remover, menu: 'Ações de Contratos', titulo: 'Remover arquivo?', caminho: '/arquivos/a1' };
const encerrarArquivo = { ...encerrar, menu: 'Ações de Contratos', titulo: 'Encerrar arquivo?', caminho: '/arquivos/a1/encerrar' };
const removerDossie = { ...remover, menu: 'Ações de Processo 1', titulo: 'Remover dossiê?', caminho: '/dossies/d1' };
const encerrarDossie = { ...encerrar, menu: 'Ações de Processo 1', titulo: 'Encerrar dossiê?', caminho: '/dossies/d1/encerrar' };

const CASOS: readonly Caso[] = [
  { nome: 'remover Arquivo, na lista', tela: <ArquivosPageClient />, ...removerArquivo },
  { nome: 'encerrar Arquivo, na lista', tela: <ArquivosPageClient />, ...encerrarArquivo },
  { nome: 'remover Arquivo, no Acervo', tela: <DocumentsExplorer />, ...removerArquivo },
  { nome: 'encerrar Arquivo, no Acervo', tela: <DocumentsExplorer />, ...encerrarArquivo },
  { nome: 'remover Arquivo, dentro dele', tela: <DocumentsExplorer />, busca: 'arquivo=a1', ...removerArquivo },
  { nome: 'encerrar Arquivo, dentro dele', tela: <DocumentsExplorer />, busca: 'arquivo=a1', ...encerrarArquivo },
  { nome: 'encerrar Dossiê', tela: <DocumentsExplorer />, busca: 'view=dossies', ...encerrarDossie },
  { nome: 'remover Dossiê, no Arquivo', tela: <DocumentsExplorer />, busca: 'arquivo=a1', ...removerDossie },
  { nome: 'remover Dossiê, em Dossiês', tela: <DocumentsExplorer />, busca: 'view=dossies', ...removerDossie },
  { nome: 'remover Dossiê, em Avulsos', tela: <DocumentsExplorer />, busca: 'view=avulsos&avulsos=dossies', ...removerDossie },
  {
    nome: 'aprovar exclusão', tela: <ExclusoesPendentesPageClient />, menu: 'Ações de Contrato', abrir: 'Aprovar', titulo: 'Aprovar exclusão?',
    confirmar: 'Aprovar exclusão', metodo: 'post', caminho: '/documents/doc-1/pedido-exclusao/aprovar',
  },
  {
    nome: 'cancelar pedido de exclusão', tela: <DocumentDetailPageClient id="doc-1" />, abrir: 'Cancelar pedido de exclusão',
    titulo: 'Cancelar pedido de exclusão?', confirmar: 'Cancelar pedido', metodo: 'post', caminho: '/documents/doc-1/restaurar',
  },
  {
    nome: 'restaurar da Lixeira', tela: <LixeiraPageClient />, abrir: 'Restaurar: Contrato', titulo: 'Restaurar documento?',
    confirmar: 'Restaurar documento', metodo: 'post', caminho: '/documents/doc-1/restaurar',
  },
  {
    nome: 'excluir Tipo documental', tela: <TiposDocumentaisAdmin />, menu: 'Ações de Ofício', abrir: 'Excluir', titulo: 'Excluir Tipo documental?',
    confirmar: 'Excluir', metodo: 'delete', caminho: '/tipos-documentais/t1',
  },
];

const DEPARTAMENTO = { id: 'dep', nome: 'Financeiro' };

beforeEach(() => {
  jest.resetAllMocks();
  Element.prototype.scrollIntoView = jest.fn();
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: {
      user: {
        id: 'eu', role: 'SUPER_ADMIN', accessToken: 'token',
        departamentoAtivo: DEPARTAMENTO,
      },
    },
    status: 'authenticated',
  });
  api.get.mockImplementation(async (rota: string) => responder(rota));
});

it.each(CASOS)('should stay open when the request fails, and close when it works: $nome', async (caso) => {
  busca = caso.busca ?? '';
  api[caso.metodo].mockRejectedValueOnce(new Error('Falha simulada')).mockResolvedValueOnce(undefined);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{caso.tela}</QueryClientProvider>, comPerfil(perfilCom([DEPARTAMENTO])));

  if (caso.menu) fireEvent.click((await screen.findAllByRole('button', { name: caso.menu }))[0] as HTMLElement);
  const papel = caso.menu ? 'menuitem' : 'button';
  fireEvent.click((await screen.findAllByRole(papel, { name: caso.abrir }))[0] as HTMLElement);
  const janela = screen.getByRole('dialog', { name: caso.titulo });
  const confirmar = within(janela).getByRole('button', { name: caso.confirmar });

  fireEvent.click(confirmar);
  await waitFor(() => expect(api[caso.metodo]).toHaveBeenCalledTimes(1));
  expect(api[caso.metodo].mock.calls[0]?.[0]).toBe(caso.caminho);
  await waitFor(() => expect(confirmar).toBeEnabled());
  expect(janela).toBeInTheDocument();

  fireEvent.click(confirmar);
  await waitFor(() => expect(janela).not.toBeInTheDocument());
  expect(api[caso.metodo]).toHaveBeenCalledTimes(2);
});
