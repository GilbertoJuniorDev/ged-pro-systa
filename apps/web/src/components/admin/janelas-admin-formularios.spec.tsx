import type { ReactElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import { CreateDepartamentoDialog } from './departamentos/create-departamento-dialog';
import { EditDepartamentoDialog } from './departamentos/edit-departamento-dialog';
import { EditUserDialog } from './edit-user-dialog';
import { LocalFormDialog } from './enderecamento/local-form-dialog';
import { CreateModuloDialog } from './modulos/create-modulo-dialog';
import { EditModuloDialog } from './modulos/edit-modulo-dialog';
import { CreatePermissaoDialog } from './permissoes/create-permissao-dialog';
import { EditPermissaoDialog } from './permissoes/edit-permissao-dialog';
import { ClasseFormDialog } from './plano-classificacao/classe-form-dialog';
import { PublicarTemporalidadeDialog } from './plano-classificacao/publicar-temporalidade-dialog';
import { TipoDocumentalFormDialog } from './tipos-documentais/tipo-documental-form-dialog';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock('@/lib/api-client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn() },
}));

const api = jest.mocked(apiClient);
const onClose = jest.fn();

const DATAS = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
const FIN = { id: 'b7f1a1de-0000-4000-8000-000000000001', nome: 'Financeiro', sigla: 'FIN', descricao: null, icone: null, cor: null, usuariosCount: 2, documentosCount: 5, isActive: true, ...DATAS };
const MODULO = { id: 'b7f1a1de-0000-4000-8000-000000000002', nome: 'Documentos', slug: 'documentos', descricao: null, icone: null, ordem: 5, isActive: true, ...DATAS };
const CLASSE = { id: 'c1', codigo: '010', nome: 'Pessoal', descricao: null, isActive: true, classeMaeId: null, departamentoIds: [FIN.id], folha: true, ...DATAS };
const LOCAL = { id: 'l1', nivel: 'SALA' as const, nome: 'Sala 1', paiId: null, ...DATAS };

const preencher = (rotulo: RegExp, valor: string) =>
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
const escolher = (rotulo: RegExp, opcao: string) => {
  fireEvent.click(screen.getByLabelText(rotulo));
  fireEvent.click(screen.getByRole('option', { name: opcao }));
};

interface Caso {
  readonly nome: string;
  readonly janela: ReactElement;
  readonly campo: RegExp;
  readonly enviar: string;
  /** Preenche o que falta para o envio passar, além de `campo`. */
  readonly completar?: () => void;
  readonly metodo: 'post' | 'patch';
  readonly caminho: string;
  readonly payload: Record<string, unknown>;
}

const CASOS: readonly Caso[] = [
  {
    nome: 'novo departamento',
    janela: <CreateDepartamentoDialog onClose={onClose} />,
    campo: /^Nome/,
    enviar: 'Criar Departamento',
    completar: () => preencher(/^Sigla/, 'RH'),
    metodo: 'post',
    caminho: '/departments',
    payload: { nome: 'Valor novo', sigla: 'RH', descricao: '', icone: null, cor: null },
  },
  {
    nome: 'editar departamento',
    janela: <EditDepartamentoDialog departamento={FIN} onClose={onClose} />,
    campo: /^Nome/,
    enviar: 'Salvar',
    metodo: 'patch',
    caminho: `/departments/${FIN.id}`,
    payload: { nome: 'Valor novo', sigla: 'FIN', descricao: '', icone: null, cor: null, isActive: true },
  },
  {
    nome: 'editar usuário',
    janela: (
      <EditUserDialog
        user={{ id: 'u1', name: 'Maria', email: 'maria@ged.local', role: 'VIEWER', isActive: true, departamentoIds: [FIN.id], createdAt: DATAS.createdAt }}
        onClose={onClose}
      />
    ),
    campo: /^Nome completo/,
    enviar: 'Salvar',
    metodo: 'patch',
    caminho: '/users/u1',
    payload: { name: 'Valor novo', role: 'VIEWER', departamentoIds: [FIN.id] },
  },
  {
    nome: 'novo módulo',
    janela: <CreateModuloDialog onClose={onClose} />,
    campo: /^Nome/,
    enviar: 'Criar Módulo',
    completar: () => preencher(/^Slug/, 'valor-novo'),
    metodo: 'post',
    caminho: '/modules',
    payload: { nome: 'Valor novo', slug: 'valor-novo', descricao: '', icone: null, ordem: 0 },
  },
  {
    nome: 'editar módulo',
    janela: <EditModuloDialog modulo={MODULO} onClose={onClose} />,
    campo: /^Nome/,
    enviar: 'Salvar',
    metodo: 'patch',
    caminho: `/modules/${MODULO.id}`,
    payload: { nome: 'Valor novo', slug: 'documentos', descricao: '', icone: '', ordem: 5, isActive: true },
  },
  {
    nome: 'nova permissão',
    janela: <CreatePermissaoDialog onClose={onClose} />,
    campo: /^Nome/,
    enviar: 'Criar',
    metodo: 'post',
    caminho: '/permissions',
    payload: { nome: 'Valor novo', descricao: '', moduloId: null },
  },
  {
    nome: 'editar permissão sem módulo',
    janela: (
      <EditPermissaoDialog
        permissao={{ id: 'p1', nome: 'documentos.criar', descricao: null, moduloId: null, modulo: null, createdAt: DATAS.createdAt }}
        onClose={onClose}
      />
    ),
    campo: /^Nome/,
    enviar: 'Salvar',
    metodo: 'patch',
    caminho: '/permissions/p1',
    payload: { nome: 'Valor novo', descricao: '', moduloId: null },
  },
  {
    nome: 'novo local',
    janela: <LocalFormDialog locais={[]} onClose={onClose} />,
    campo: /^Nome/,
    enviar: 'Salvar',
    metodo: 'post',
    caminho: '/enderecamentos',
    payload: { nome: 'Valor novo', nivel: 'PREDIO' },
  },
  {
    nome: 'editar local',
    janela: <LocalFormDialog locais={[LOCAL]} local={LOCAL} onClose={onClose} />,
    campo: /^Nome/,
    enviar: 'Salvar',
    metodo: 'patch',
    caminho: '/enderecamentos/l1',
    payload: { nome: 'Valor novo', paiId: null },
  },
  {
    nome: 'nova Classe',
    janela: <ClasseFormDialog classes={[CLASSE]} onClose={onClose} />,
    campo: /^Nome/,
    enviar: 'Salvar',
    completar: () => preencher(/^Código/, '020'),
    metodo: 'post',
    caminho: '/classes',
    payload: { codigo: '020', nome: 'Valor novo', descricao: null, departamentoIds: [] },
  },
  {
    nome: 'editar Classe',
    janela: <ClasseFormDialog classes={[CLASSE]} classe={CLASSE} onClose={onClose} />,
    campo: /^Nome/,
    enviar: 'Salvar',
    metodo: 'patch',
    caminho: '/classes/c1',
    payload: { codigo: '010', nome: 'Valor novo', descricao: null, classeMaeId: null, departamentoIds: [FIN.id] },
  },
  {
    nome: 'publicar Temporalidade',
    janela: <PublicarTemporalidadeDialog classe={CLASSE} onClose={onClose} />,
    campo: /^Base legal/,
    enviar: 'Publicar versão',
    completar: () => {
      preencher(/^Prazo corrente/, '2');
      preencher(/^Prazo intermediário/, '5');
      escolher(/^Evento de início/, 'Data do documento');
      escolher(/^Destinação/, 'Eliminação');
    },
    metodo: 'post',
    caminho: '/classes/c1/temporalidades',
    payload: {
      prazoCorrente: 2,
      prazoIntermediario: 5,
      unidade: 'ANOS',
      eventoInicio: 'DATA_DOCUMENTO',
      destinacao: 'ELIMINACAO',
      vigenteDesde: '2026-06-15',
      baseLegal: 'Valor novo',
      observacao: null,
    },
  },
  {
    nome: 'novo Tipo documental',
    janela: <TipoDocumentalFormDialog onClose={onClose} />,
    campo: /^Nome/,
    enviar: 'Salvar',
    metodo: 'post',
    caminho: '/tipos-documentais',
    payload: { nome: 'Valor novo', descricao: null },
  },
];

const janela = () => screen.getByRole('dialog');
const aviso = () => screen.queryByRole('dialog', { name: 'Descartar alterações?' });
const esc = () => fireEvent.keyDown(document.body, { key: 'Escape' });
const clicar = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }));

async function abrir({ janela: elemento }: Caso): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{elemento}</QueryClientProvider>);
  // As opções chegam depois da janela: não podem marcá-la como alterada.
  await waitFor(() => expect(client.isFetching()).toBe(0));
}

beforeEach(() => {
  // 22:30 de 15/06 em São Paulo: em UTC já é dia 16.
  jest.useFakeTimers({ now: new Date('2026-06-16T01:30:00Z'), advanceTimers: true });
  jest.resetAllMocks();
  Element.prototype.scrollIntoView = jest.fn();
  (useSession as jest.Mock).mockReturnValue({
    data: { user: { id: 'admin', role: 'SUPER_ADMIN', accessToken: 'token' } },
    update: jest.fn(),
  });
  api.get.mockImplementation(async (caminho: string) => (caminho === '/departments' ? [FIN] : [MODULO]));
});

afterEach(() => jest.useRealTimers());

describe.each(CASOS)('janela de administração: $nome', (caso) => {
  it('should close without asking when nothing changed', async () => {
    await abrir(caso);
    expect(janela()).toHaveAccessibleName();
    esc();
    expect(aviso()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('should ask before discarding, but not after the value is restored', async () => {
    await abrir(caso);
    const campo = screen.getByLabelText<HTMLInputElement>(caso.campo);
    const original = campo.value;

    preencher(caso.campo, 'Valor novo');
    esc();
    expect(aviso()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    clicar('Continuar editando');
    expect(campo).toHaveValue('Valor novo');

    preencher(caso.campo, original);
    esc();
    expect(aviso()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('should keep the typed values when the request fails, then save and close', async () => {
    api[caso.metodo].mockRejectedValueOnce(new Error('Falha simulada')).mockResolvedValueOnce({});
    await abrir(caso);
    preencher(caso.campo, 'Valor novo');
    caso.completar?.();

    clicar(caso.enviar);
    await waitFor(() => expect(api[caso.metodo]).toHaveBeenCalledTimes(1));
    expect(api[caso.metodo]).toHaveBeenLastCalledWith(caso.caminho, caso.payload, expect.anything());
    await waitFor(() => expect(screen.getByRole('button', { name: caso.enviar })).toBeEnabled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(caso.campo)).toHaveValue('Valor novo');

    clicar(caso.enviar);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(aviso()).not.toBeInTheDocument();
  });
});

it('should show the current status of the departamento and send the change', async () => {
  api.patch.mockResolvedValue({});
  const caso = CASOS[1];
  if (!caso) throw new Error('caso ausente');
  await abrir(caso);

  const ativo = screen.getByLabelText('Departamento ativo');
  expect(ativo).toBeChecked();
  fireEvent.click(ativo);
  clicar('Salvar');
  await waitFor(() => clicar('Inativar'));

  await waitFor(() =>
    expect(api.patch).toHaveBeenCalledWith(
      caso.caminho,
      expect.objectContaining({ isActive: false }),
      expect.anything(),
    ),
  );
});

// A janela base desliga a validação do navegador: a mensagem tem de vir do formulário.
it.each(['novo módulo', 'editar módulo'])('should explain an invalid order in Portuguese: %s', async (nome) => {
  const caso = CASOS.find((item) => item.nome === nome);
  if (!caso) throw new Error('caso ausente');
  await abrir(caso);
  preencher(caso.campo, 'Valor novo');
  caso.completar?.();

  preencher(/^Ordem/, '-1');
  clicar(caso.enviar);
  expect(await screen.findByText('Não pode ser negativo')).toBeInTheDocument();
  preencher(/^Ordem/, '1.5');
  expect(await screen.findByText('Deve ser um número inteiro')).toBeInTheDocument();
  expect(api[caso.metodo]).not.toHaveBeenCalled();
});
