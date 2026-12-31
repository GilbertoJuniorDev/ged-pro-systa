import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { PERFIL_PRONTO, type ConcessaoDto, type PerfilDto } from '@ged/types';
import { apiClient } from '@/lib/api-client';
import { PerfisDoUsuario } from './perfis-do-usuario';
import type { PerfisEscolhidos } from './perfis-escolhidos';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/lib/api-client', () => ({ apiClient: { get: jest.fn() } }));

const api = jest.mocked(apiClient);
const { ADMINISTRADOR, AUDITOR, GESTOR_DOCUMENTAL, CONSULTA } = PERFIL_PRONTO;
const PERFIS: readonly PerfilDto[] = [
  { id: ADMINISTRADOR, nome: 'Administrador', escopo: 'EMPRESA', descricao: null, permissoes: ['ACESSAR_TODOS_DEPARTAMENTOS', 'GERENCIAR_USUARIOS_PERFIS'], pessoas: 1 },
  { id: AUDITOR, nome: 'Auditor', escopo: 'EMPRESA', descricao: null, permissoes: ['CONSULTAR_AUDITORIA'], pessoas: 1 },
  { id: CONSULTA, nome: 'Consulta', escopo: 'DEPARTAMENTO', descricao: null, permissoes: ['VISUALIZAR', 'BAIXAR'], pessoas: 1 },
  { id: GESTOR_DOCUMENTAL, nome: 'Gestor', escopo: 'DEPARTAMENTO', descricao: null, permissoes: ['VISUALIZAR', 'CLASSIFICAR', 'APROVAR_EXCLUSAO'], pessoas: 1 },
];
const DEPARTAMENTOS = [
  { id: 'rh', nome: 'RH', isActive: true },
  { id: 'fin', nome: 'Financeiro', isActive: true },
  { id: 'velho', nome: 'Extinto', isActive: false },
  { id: 'arq', nome: 'Arquivo morto', isActive: false },
];
const TUDO: ConcessaoDto = { empresa: {}, departamentos: {}, demaisDepartamentos: {} };
const NENHUM: PerfisEscolhidos = { perfilEmpresaId: null, departamentos: [] };

const onChange = jest.fn();

async function abrir({
  concessao = TUDO,
  atual = NENHUM,
  motivoBloqueio,
  modoUso = 'GED',
}: {
  concessao?: ConcessaoDto | Error;
  atual?: PerfisEscolhidos;
  motivoBloqueio?: string;
  modoUso?: 'RED' | 'GED';
} = {}): Promise<void> {
  (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'eu', accessToken: 't', modoUso } } });
  api.get.mockImplementation((caminho: string) => {
    if (caminho === '/perfis') return Promise.resolve(PERFIS);
    if (caminho === '/departments') return Promise.resolve(DEPARTAMENTOS);
    return concessao instanceof Error ? Promise.reject(concessao) : Promise.resolve(concessao);
  });
  function Tela() {
    const [value, setValue] = useState(atual);
    return (
      <PerfisDoUsuario
        value={value}
        atual={atual}
        motivoBloqueio={motivoBloqueio}
        onChange={(novo) => {
          onChange(novo);
          setValue(novo);
        }}
      />
    );
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><Tela /></QueryClientProvider>);
  await waitFor(() => expect(client.isFetching()).toBe(0));
}

const campo = (nome: string) => screen.getByRole('button', { name: nome });
const opcao = (nome: RegExp | string) => screen.getByRole('option', { name: nome });

beforeAll(() => {
  Element.prototype.scrollIntoView ??= jest.fn();
});
beforeEach(() => jest.resetAllMocks());

it('should give a perfil of the company and one in each departamento, saying what each allows', async () => {
  await abrir();
  const nomes = screen.getAllByRole('listitem').map((item) => within(item).getByRole('button').getAttribute('id'));
  expect(nomes).toEqual(['perfil-fin', 'perfil-rh']); // por nome, só os ativos

  fireEvent.click(campo('Perfil da empresa'));
  fireEvent.click(opcao('Auditor'));
  expect(onChange).toHaveBeenLastCalledWith({ perfilEmpresaId: AUDITOR, departamentos: [] });
  expect(screen.getByText('Permite: Consultar Auditoria.')).toBeInTheDocument();

  fireEvent.click(campo('RH'));
  fireEvent.click(opcao('Consulta'));
  expect(onChange).toHaveBeenLastCalledWith({
    perfilEmpresaId: AUDITOR,
    departamentos: [{ departamentoId: 'rh', perfilId: CONSULTA }],
  });
  expect(screen.getByText('Permite: Visualizar, Baixar.')).toBeInTheDocument();
});

it('should change and take away the perfis the person already has', async () => {
  await abrir({ atual: { perfilEmpresaId: AUDITOR, departamentos: [{ departamentoId: 'rh', perfilId: CONSULTA }] } });

  fireEvent.click(campo('RH'));
  fireEvent.click(opcao('Gestor'));
  expect(onChange).toHaveBeenLastCalledWith({
    perfilEmpresaId: AUDITOR,
    departamentos: [{ departamentoId: 'rh', perfilId: GESTOR_DOCUMENTAL }],
  });
  fireEvent.click(campo('RH'));
  fireEvent.click(opcao('Sem acesso'));
  fireEvent.click(campo('Perfil da empresa'));
  fireEvent.click(opcao('Nenhum'));
  expect(onChange).toHaveBeenLastCalledWith({ perfilEmpresaId: null, departamentos: [] });
});

it('should keep an inactive departamento in sight while the person has a perfil in it', async () => {
  await abrir({ atual: { perfilEmpresaId: null, departamentos: [{ departamentoId: 'velho', perfilId: CONSULTA }] } });
  expect(campo('Extinto (inativo)')).toHaveAccessibleDescription('Consulta');
  expect(screen.queryByRole('button', { name: /Arquivo morto/ })).not.toBeInTheDocument();

  fireEvent.click(campo('Extinto (inativo)'));
  expect(opcao('Sem acesso')).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Gestor' })).not.toBeInTheDocument();
});

it('should offer disabled, with the reason, a perfil that cannot be granted in that place', async () => {
  await abrir({
    concessao: {
      empresa: { [ADMINISTRADOR]: ['ACESSAR_TODOS_DEPARTAMENTOS'] },
      departamentos: { fin: {} },
      demaisDepartamentos: { [GESTOR_DOCUMENTAL]: ['CLASSIFICAR', 'APROVAR_EXCLUSAO'] },
    },
  });

  fireEvent.click(campo('RH'));
  expect(opcao(/^Gestor/)).toHaveAttribute('aria-disabled', 'true');
  expect(opcao(/^Gestor/)).toHaveTextContent('Você não tem "Classificar", "Aprovar exclusão".');
  fireEvent.click(campo('RH'));

  fireEvent.click(campo('Financeiro')); // onde quem concede tem o perfil que permite
  expect(opcao('Gestor')).not.toHaveAttribute('aria-disabled');
  fireEvent.click(campo('Financeiro'));

  fireEvent.click(campo('Perfil da empresa'));
  expect(opcao(/^Administrador/)).toHaveTextContent('Você não tem "Acessar todos os departamentos".');
});

it('should name what is missing in the words of the RED, even what it hides', async () => {
  await abrir({ modoUso: 'RED', concessao: { ...TUDO, demaisDepartamentos: { [GESTOR_DOCUMENTAL]: ['CLASSIFICAR', 'APROVAR_EXCLUSAO'] } } });
  fireEvent.click(campo('RH'));
  expect(opcao(/^Gestor/)).toHaveTextContent(
    'Você não tem "Definir categoria", "Aprovar exclusão (só no GED)".',
  );
});

it('should lock a perfil that cannot be taken away', async () => {
  await abrir({
    atual: { perfilEmpresaId: null, departamentos: [{ departamentoId: 'rh', perfilId: GESTOR_DOCUMENTAL }] },
    concessao: { ...TUDO, demaisDepartamentos: { [GESTOR_DOCUMENTAL]: ['CLASSIFICAR'] } },
  });
  expect(campo('RH')).toBeDisabled();
  expect(screen.getByText('Só muda este perfil quem tem as permissões dele. Você não tem "Classificar".')).toBeInTheDocument();
  expect(campo('Financeiro')).toBeEnabled();
});

it('should lock everything, with the reason, when the person cannot receive perfis from whom is signed in', async () => {
  await abrir({ motivoBloqueio: 'Ninguém altera os próprios perfis.' });
  expect(screen.getByText('Ninguém altera os próprios perfis.')).toBeInTheDocument();
  for (const nome of ['Perfil da empresa', 'Financeiro', 'RH']) expect(campo(nome)).toBeDisabled();
});

it('should say that a perfil reaches every departamento', async () => {
  await abrir({ atual: { perfilEmpresaId: ADMINISTRADOR, departamentos: [] } });
  expect(screen.getByText(/O perfil Administrador já acessa todos os departamentos/)).toBeInTheDocument();
});

it('should offer nothing when it is not known what can be granted', async () => {
  await abrir({ concessao: new Error('fora do ar') });
  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar os perfis.');
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
