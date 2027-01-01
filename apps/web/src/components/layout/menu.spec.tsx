import type { ReactElement } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { PERMISSOES_DA_EMPRESA, type PermissaoDoDepartamento } from '@ged/types';
import { SettingsPageClient } from '@/app/(dashboard)/configuracoes/_components/settings-page-client';
import { comPerfil, perfilCom, TUDO_NO_DEPARTAMENTO } from '../../../test/perfil';
import { Sidebar } from './sidebar';

jest.mock('next/navigation', () => ({ usePathname: jest.fn() }));
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/providers/navigation-provider', () => ({ useNavigation: () => ({ startNavigation: jest.fn() }) }));
jest.mock('./user-menu', () => ({ UserMenu: () => null }));
jest.mock('@/components/branding/logo', () => ({ Logo: () => null }));

/**
 * O que cada pessoa vê no menu, por perfil e Modo de uso, nas três apresentações e na página de
 * entrada de Configurações. As listas vêm da spec #50; quem abre cada endereço está provado em
 * `src/acesso-rotas.spec.tsx`.
 */
const PORTAL = 'Portal (abre em nova aba)';
const RAIZ = ['Dashboard', 'Acervo', 'Arquivos', 'Protocolo'];
const CADASTROS = ['Departamentos', 'Usuários', 'Perfis e permissões', 'Aparência', 'Empresa e modo de uso'];
const SUPER = ['Assinatura', 'Logs de erro'];
const GESTAO = [
  'Classificar documentos', 'Avaliação', 'Transferências', 'Recolhimento', 'Eliminação', 'Exclusões pendentes',
];
const PERMISSOES = [
  'VISUALIZAR', 'PROTOCOLAR', 'CLASSIFICAR', 'TRANSFERIR_RECOLHER', 'APROVAR_EXCLUSAO', 'MONTAR_ELIMINACAO',
] as const;
const FIN = { id: 'dept-fin', nome: 'Financeiro' };

interface Caso {
  readonly nome: string;
  readonly user: Record<string, unknown>;
  /** No Departamento ativo; sem elas, a pessoa não está em nenhum. */
  readonly permissoes?: readonly PermissaoDoDepartamento[];
  readonly raiz: readonly string[];
  readonly gestao: readonly string[];
  readonly configuracoes: readonly string[];
}

const CASOS: readonly Caso[] = [
  {
    nome: 'Super Admin no GED',
    user: { superAdmin: true, modoUso: 'GED' },
    permissoes: TUDO_NO_DEPARTAMENTO,
    raiz: [...RAIZ, 'Gestão documental', PORTAL, 'Configurações'],
    gestao: GESTAO,
    configuracoes: [
      'Plano de Classificação', 'Tabela de Temporalidade', 'Tipos documentais', 'Endereçamento',
      ...CADASTROS, 'Auditoria', 'Sobre', ...SUPER,
    ],
  },
  {
    nome: 'Super Admin no RED',
    user: { superAdmin: true, modoUso: 'RED' },
    permissoes: TUDO_NO_DEPARTAMENTO,
    raiz: [...RAIZ, PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: [
      'Categorias', 'Tipos documentais', 'Endereçamento',
      ...CADASTROS, 'Auditoria', 'Sobre', ...SUPER,
    ],
  },
  {
    nome: 'administrador no GED',
    user: { modoUso: 'GED', permissoesDaEmpresa: PERMISSOES_DA_EMPRESA },
    permissoes: TUDO_NO_DEPARTAMENTO,
    raiz: [...RAIZ, 'Gestão documental', PORTAL, 'Configurações'],
    gestao: GESTAO,
    configuracoes: [
      'Plano de Classificação', 'Tabela de Temporalidade', 'Tipos documentais', 'Endereçamento',
      ...CADASTROS, 'Auditoria', 'Sobre',
    ],
  },
  {
    nome: 'usuário com as permissões, no GED',
    user: { modoUso: 'GED' },
    permissoes: PERMISSOES,
    raiz: [...RAIZ, 'Gestão documental', PORTAL, 'Configurações'],
    gestao: GESTAO,
    configuracoes: ['Plano de Classificação', 'Tabela de Temporalidade', 'Sobre'],
  },
  {
    nome: 'usuário sem as permissões, no GED',
    user: { modoUso: 'GED' },
    permissoes: ['VISUALIZAR'],
    raiz: ['Dashboard', 'Acervo', 'Arquivos', PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: ['Plano de Classificação', 'Tabela de Temporalidade', 'Sobre'],
  },
  {
    nome: 'quem só transfere, no GED',
    user: { modoUso: 'GED' },
    permissoes: ['VISUALIZAR', 'TRANSFERIR_RECOLHER'],
    raiz: ['Dashboard', 'Acervo', 'Arquivos', 'Gestão documental', PORTAL, 'Configurações'],
    gestao: ['Avaliação', 'Transferências', 'Recolhimento'],
    configuracoes: ['Plano de Classificação', 'Tabela de Temporalidade', 'Sobre'],
  },
  ...(['MONTAR_ELIMINACAO', 'APROVAR_ELIMINACAO'] as const).map((codigo) => ({
    nome: `quem só tem ${codigo}, no GED`,
    user: { modoUso: 'GED' },
    permissoes: ['VISUALIZAR', codigo],
    raiz: ['Dashboard', 'Acervo', 'Arquivos', 'Gestão documental', PORTAL, 'Configurações'],
    gestao: ['Eliminação'],
    configuracoes: ['Plano de Classificação', 'Tabela de Temporalidade', 'Sobre'],
  } satisfies Caso)),
  {
    nome: 'usuário com as permissões, no RED',
    user: { modoUso: 'RED' },
    permissoes: PERMISSOES,
    raiz: [...RAIZ, PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: ['Categorias', 'Sobre'],
  },
  {
    nome: 'quem só gerencia departamentos',
    user: { temDepartamentos: false, modoUso: 'GED', permissoesDaEmpresa: ['GERENCIAR_DEPARTAMENTOS'] },
    raiz: [PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: ['Departamentos', 'Sobre'],
  },
  {
    nome: 'quem só consulta a Auditoria',
    user: { temDepartamentos: false, modoUso: 'RED', permissoesDaEmpresa: ['CONSULTAR_AUDITORIA'] },
    raiz: [PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: ['Auditoria', 'Sobre'],
  },
  {
    nome: 'quem só troca o Modo de uso',
    user: { temDepartamentos: false, modoUso: 'GED', permissoesDaEmpresa: ['TROCAR_MODO_USO'] },
    raiz: [PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: ['Empresa e modo de uso', 'Sobre'],
  },
  {
    nome: 'quem só mantém o plano, sem abrir o Acervo',
    user: { temDepartamentos: false, modoUso: 'GED', permissoesDaEmpresa: ['GERENCIAR_CLASSIFICACAO'] },
    raiz: [PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: ['Plano de Classificação', 'Tabela de Temporalidade', 'Sobre'],
  },
  {
    nome: 'usuário sem departamento',
    user: { temDepartamentos: false, modoUso: 'GED' },
    raiz: [PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: ['Sobre'],
  },
];

function abrir(tela: ReactElement, { user, permissoes }: Caso, pathname = '/') {
  (useSession as jest.Mock).mockReturnValue({
    data: { user: { ...user, departamentoAtivo: permissoes ? FIN : null } },
    status: 'authenticated',
  });
  jest.mocked(usePathname).mockReturnValue(pathname);
  render(tela, comPerfil(perfilCom(permissoes ? [{ ...FIN, permissoes }] : [])));
}

const barra = ({ user }: Caso) => <Sidebar user={{ superAdmin: user['superAdmin'] === true }} isOpen onClose={jest.fn()} />;

const nome = (el: HTMLElement) => el.getAttribute('aria-label') ?? el.textContent ?? '';
const nomes = (els: readonly HTMLElement[]) => els.map(nome);

beforeAll(() => {
  window.matchMedia = jest.fn().mockReturnValue({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  });
});

/** Raiz e filhos de uma barra com textos; os grupos são expandidos antes. */
function lerComTextos(nav: HTMLElement) {
  within(nav).queryAllByRole('button', { name: /^Expandir / }).forEach((b) => fireEvent.click(b));
  const filhos = (grupo: string) => {
    const botao = within(nav).queryByRole('button', { name: `Recolher ${grupo}` });
    const lista = botao?.closest('div:has(ul)')?.querySelector('ul');
    return lista ? nomes(within(lista).getAllByRole('link')) : [];
  };
  const raiz = [...nav.querySelectorAll<HTMLElement>('a, button[aria-expanded]')]
    .filter((el) => !el.closest('ul') && !(el.tagName === 'BUTTON' && el.parentElement?.querySelector(':scope > a')))
    .map((el) => (el.tagName === 'BUTTON' ? (el.textContent ?? '') : nome(el)));
  return { raiz, gestao: filhos('Gestão documental'), configuracoes: filhos('Configurações') };
}

describe.each(CASOS)('$nome', (caso) => {
  const { raiz, gestao, configuracoes } = caso;

  it('should see the same items in the full sidebar and in the drawer', () => {
    abrir(barra(caso), caso);
    const [, completa] = screen.getAllByRole('navigation', { name: 'Principal' });
    const gaveta = within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('navigation');

    for (const nav of [completa, gaveta]) {
      expect(lerComTextos(nav as HTMLElement)).toEqual({ raiz, gestao, configuracoes });
    }
  });

  it('should see the same items in the icon rail', () => {
    abrir(barra(caso), caso);
    const [icones] = screen.getAllByRole('navigation', { name: 'Principal' });
    const rail = within(icones as HTMLElement);
    const doGrupo = (grupo: string) => {
      const botao = rail.queryByRole('button', { name: grupo });
      if (!botao) return [];
      fireEvent.click(botao);
      const itens = nomes(within(rail.getByRole('list', { name: grupo })).getAllByRole('link'));
      fireEvent.click(botao);
      return itens;
    };

    expect(nomes([...(icones as HTMLElement).querySelectorAll<HTMLElement>('a, button')])).toEqual(raiz);
    expect(doGrupo('Gestão documental')).toEqual(gestao);
    expect(doGrupo('Configurações')).toEqual(['Configurações', ...configuracoes]);
  });

  it('should see the items of Configurações on its entry page', () => {
    abrir(<SettingsPageClient />, caso, '/configuracoes');

    const lista = screen.getByRole('list', { name: 'Itens de Configurações' });
    expect(nomes(within(lista).getAllByRole('heading', { level: 2 }))).toEqual(configuracoes);
  });
});
