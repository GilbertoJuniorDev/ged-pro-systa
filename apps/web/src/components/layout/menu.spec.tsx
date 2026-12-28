import { fireEvent, render, screen, within } from '@testing-library/react';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { PERMISSOES_DA_EMPRESA } from '@ged/types';
import { SettingsPageClient } from '@/app/(dashboard)/configuracoes/_components/settings-page-client';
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
const SUPER = ['Módulos', 'Permissões', 'Assinatura', 'Logs de erro'];
const GESTAO = ['Classificar documentos', 'Transferências', 'Exclusões pendentes'];
const PERMISSOES = ['DOCUMENTS_CREATE', 'DOCUMENTS_CLASSIFY', 'DOCUMENTS_APPROVE_DELETE'];

interface Caso {
  readonly nome: string;
  readonly user: Record<string, unknown>;
  readonly raiz: readonly string[];
  readonly gestao: readonly string[];
  readonly configuracoes: readonly string[];
}

const CASOS: readonly Caso[] = [
  {
    nome: 'Super Admin no GED',
    user: { role: 'SUPER_ADMIN', modoUso: 'GED' },
    raiz: [...RAIZ, 'Gestão documental', PORTAL, 'Configurações'],
    gestao: GESTAO,
    configuracoes: [
      'Plano de Classificação', 'Tabela de Temporalidade', 'Tipos documentais', 'Endereçamento',
      ...CADASTROS, 'Auditoria', 'Sobre', ...SUPER,
    ],
  },
  {
    nome: 'Super Admin no RED',
    user: { role: 'SUPER_ADMIN', modoUso: 'RED' },
    raiz: [...RAIZ, PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: [
      'Categorias', 'Tipos documentais', 'Endereçamento',
      ...CADASTROS, 'Auditoria', 'Sobre', ...SUPER,
    ],
  },
  {
    nome: 'administrador no GED',
    user: { role: 'ADMIN', modoUso: 'GED', permissoesDaEmpresa: PERMISSOES_DA_EMPRESA },
    raiz: [...RAIZ, 'Gestão documental', PORTAL, 'Configurações'],
    gestao: GESTAO,
    configuracoes: [
      'Plano de Classificação', 'Tabela de Temporalidade', 'Tipos documentais', 'Endereçamento',
      ...CADASTROS, 'Sobre',
    ],
  },
  {
    nome: 'usuário com as permissões, no GED',
    user: { role: 'VIEWER', modoUso: 'GED', modulos: ['documentos'], permissoes: PERMISSOES },
    raiz: [...RAIZ, 'Gestão documental', PORTAL, 'Configurações'],
    gestao: GESTAO,
    configuracoes: ['Plano de Classificação', 'Tabela de Temporalidade', 'Sobre'],
  },
  {
    nome: 'usuário sem as permissões, no GED',
    user: { role: 'VIEWER', modoUso: 'GED', modulos: ['documentos'] },
    raiz: ['Dashboard', 'Acervo', 'Arquivos', 'Gestão documental', PORTAL, 'Configurações'],
    gestao: ['Transferências'],
    configuracoes: ['Plano de Classificação', 'Tabela de Temporalidade', 'Sobre'],
  },
  {
    nome: 'usuário com as permissões, no RED',
    user: { role: 'VIEWER', modoUso: 'RED', modulos: ['documentos'], permissoes: PERMISSOES },
    raiz: [...RAIZ, PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: ['Categorias', 'Sobre'],
  },
  {
    nome: 'quem só gerencia departamentos',
    user: { role: 'VIEWER', modoUso: 'GED', permissoesDaEmpresa: ['GERENCIAR_DEPARTAMENTOS'] },
    raiz: ['Dashboard', PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: ['Departamentos', 'Sobre'],
  },
  {
    nome: 'quem só troca o Modo de uso',
    user: { role: 'VIEWER', modoUso: 'GED', permissoesDaEmpresa: ['TROCAR_MODO_USO'] },
    raiz: ['Dashboard', PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: ['Empresa e modo de uso', 'Sobre'],
  },
  {
    nome: 'quem só mantém o plano, sem abrir o Acervo',
    user: { role: 'VIEWER', modoUso: 'GED', permissoesDaEmpresa: ['GERENCIAR_CLASSIFICACAO'] },
    raiz: ['Dashboard', PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: ['Plano de Classificação', 'Tabela de Temporalidade', 'Sobre'],
  },
  {
    nome: 'usuário sem módulo',
    user: { role: 'VIEWER', modoUso: 'GED', permissoes: PERMISSOES },
    raiz: ['Dashboard', PORTAL, 'Configurações'],
    gestao: [],
    configuracoes: ['Sobre'],
  },
];

function entrar(user: Record<string, unknown>, pathname = '/') {
  (useSession as jest.Mock).mockReturnValue({ data: { user }, status: 'authenticated' });
  jest.mocked(usePathname).mockReturnValue(pathname);
}

const abrir = (user: Record<string, unknown>) =>
  render(<Sidebar user={{ role: String(user['role']) }} isOpen onClose={jest.fn()} />);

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

describe.each(CASOS)('$nome', ({ user, raiz, gestao, configuracoes }) => {
  it('should see the same items in the full sidebar and in the drawer', () => {
    entrar(user);
    abrir(user);
    const [, completa] = screen.getAllByRole('navigation', { name: 'Principal' });
    const gaveta = within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('navigation');

    for (const nav of [completa, gaveta]) {
      expect(lerComTextos(nav as HTMLElement)).toEqual({ raiz, gestao, configuracoes });
    }
  });

  it('should see the same items in the icon rail', () => {
    entrar(user);
    abrir(user);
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
    entrar(user, '/configuracoes');
    render(<SettingsPageClient />);

    const lista = screen.getByRole('list', { name: 'Itens de Configurações' });
    expect(nomes(within(lista).getAllByRole('heading', { level: 2 }))).toEqual(configuracoes);
  });
});
