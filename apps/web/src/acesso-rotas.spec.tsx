/** @jest-environment node */
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest, type NextResponse } from 'next/server';
import { useSession } from 'next-auth/react';
import { PERMISSOES_DA_EMPRESA, type PermissaoDaEmpresa } from '@ged/types';
import { useNavSections } from '@/components/layout/use-nav-sections';
import middleware from './middleware';

// O `auth` só entrega a sessão ao handler: aqui o teste chama o handler com a sessão que quiser.
jest.mock('@/lib/auth', () => ({ auth: (handler: unknown) => handler }));
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));

/**
 * Quem abre cada endereço, pela permissão que o perfil dá. Só muda quando uma regra de acesso muda:
 * lugar e nome de um item não dão nem tiram acesso.
 */
type Regra = 'TODOS' | 'ACERVO' | 'SUPER_ADMIN' | PermissaoDaEmpresa;

const ROTAS: ReadonlyArray<readonly [readonly Regra[], readonly string[]]> = [
  [
    ['TODOS'],
    [
      '/',
      '/portal',
      '/sobre',
      '/configuracoes', // mostra a cada um só o que pode abrir
      '/selecionar-departamento',
      '/admin/settings', // só levam a telas de todos
      '/admin/sobre',
    ],
  ],
  [
    ['ACERVO'],
    [
      '/documents',
      '/documents/doc-1',
      '/documents/arquivos',
      '/documents/arquivos/arq-1',
      '/documents/classificar-documentos',
      '/documents/dossies',
      '/documents/exclusoes-pendentes',
      '/documents/lixeira',
      '/documents/transferencias',
      '/documents/upload',
    ],
  ],
  [
    ['ACERVO', 'GERENCIAR_CLASSIFICACAO'],
    ['/documents/classificacao', '/documents/temporalidade', '/admin/plano-classificacao'],
  ],
  [
    ['GERENCIAR_USUARIOS_PERFIS'],
    ['/admin/perfis', '/admin/modulos', '/admin/permissoes', '/admin/users', '/admin/users/new', '/admin/users/usr-1'],
  ],
  [['GERENCIAR_DEPARTAMENTOS'], ['/admin/departamentos']],
  [['GERENCIAR_ENDERECAMENTO_TIPOS'], ['/admin/enderecamento', '/admin/tipos-documentais']],
  [['EDITAR_CONFIGURACOES'], ['/admin/aparencia', '/admin/aparencia-portal', '/admin/aparencia-sistema']],
  [['EDITAR_CONFIGURACOES', 'TROCAR_MODO_USO'], ['/admin/empresa']],
  [
    ['SUPER_ADMIN'],
    [
      '/admin',
      '/admin/assinatura',
      '/admin/audit-logs',
      '/admin/logs',
      '/admin/tela-ainda-sem-regra',
      '/configuracoes/assinatura',
    ],
  ],
];

/** Endereços antigos: quem os abria chega ao novo; os outros continuam barrados. */
const MUDARAM: Readonly<Record<string, string>> = {
  '/admin/aparencia-portal': '/admin/aparencia?aba=portal',
  '/admin/aparencia-sistema': '/admin/aparencia',
  '/admin/modulos': '/admin/perfis',
  '/admin/permissoes': '/admin/perfis',
  '/admin/settings': '/configuracoes',
  '/admin/plano-classificacao': '/documents/classificacao',
  '/admin/sobre': '/sobre',
  '/documents/arquivos/arq-1': '/documents?arquivo=arq-1',
};

/** Regras que a própria página aplica, depois do middleware (`SomenteGed` e o aviso de permissão). */
const SO_NO_GED = [
  '/documents/classificar-documentos',
  '/documents/exclusoes-pendentes',
  '/documents/temporalidade',
  '/documents/transferencias',
];
const PERMISSAO_DA_PAGINA: Readonly<Record<string, string>> = {
  '/documents/classificar-documentos': 'DOCUMENTS_CLASSIFY',
  '/documents/exclusoes-pendentes': 'DOCUMENTS_APPROVE_DELETE',
  '/documents/lixeira': 'DOCUMENTS_DELETE',
  '/documents/upload': 'DOCUMENTS_CREATE',
};

const PERMISSOES = ['DOCUMENTS_CREATE', 'DOCUMENTS_DELETE', 'DOCUMENTS_APPROVE_DELETE', 'DOCUMENTS_CLASSIFY'];

const ACERVO = { modulos: ['documentos'] };

/** Cada pessoa como `GET /auth/me` a descreve, e as regras que ela cumpre. */
const PERFIS: readonly (readonly [string, Record<string, unknown>, readonly Regra[]])[] = [
  [
    'Super Admin',
    { role: 'SUPER_ADMIN' },
    ['TODOS', 'ACERVO', 'SUPER_ADMIN', ...PERMISSOES_DA_EMPRESA],
  ],
  [
    'Administrador',
    { role: 'ADMIN', permissoesDaEmpresa: PERMISSOES_DA_EMPRESA },
    ['TODOS', 'ACERVO', ...PERMISSOES_DA_EMPRESA],
  ],
  [
    'Administrador a quem tiraram usuários e departamentos',
    { role: 'ADMIN', permissoesDaEmpresa: ['EDITAR_CONFIGURACOES'] },
    ['TODOS', 'ACERVO', 'EDITAR_CONFIGURACOES'],
  ],
  // Um perfil da empresa com uma permissão só: abre a sua parte e nenhuma outra.
  ...PERMISSOES_DA_EMPRESA.map(
    (codigo) => [`só ${codigo}`, { role: 'VIEWER', permissoesDaEmpresa: [codigo] }, ['TODOS', codigo]] as const,
  ),
  ['Gestor documental', { role: 'VIEWER', ...ACERVO, permissoes: PERMISSOES }, ['TODOS', 'ACERVO']],
  ['Consulta', { role: 'VIEWER', ...ACERVO }, ['TODOS', 'ACERVO']],
  ['permissões antigas, sem módulo', { role: 'VIEWER', permissoes: PERMISSOES }, ['TODOS']],
  ['sem perfil nenhum', { role: 'VIEWER' }, ['TODOS']],
];

/** Endereço completo para onde este usuário é mandado; `null` quando abre ali mesmo. */
function desvio(path: string, user: Record<string, unknown> | null): URL | null {
  const session = user && {
    user: {
      modulos: [],
      permissoes: [],
      departamentos: [{ id: 'dep-1', nome: 'Financeiro' }],
      selectedDepartmentId: 'dep-1',
      ...user,
    },
  };
  const req = Object.assign(new NextRequest(`http://ged.local${path}`), { auth: session });
  const handler = middleware as unknown as (req: NextRequest) => NextResponse;
  const location = handler(req).headers.get('location');
  return location === null ? null : new URL(location);
}

function destino(path: string, user: Record<string, unknown> | null): string | null {
  const url = desvio(path, user);
  return url && url.pathname + url.search;
}

/** Endereços que o menu oferece a este usuário. */
function itensDoMenu(user: Record<string, unknown>): string[] {
  jest.mocked(useSession as jest.Mock).mockReturnValue({ data: { user }, status: 'authenticated' });
  let hrefs: string[] = [];
  function Menu() {
    hrefs = useNavSections()
      .flatMap(({ items }) => items.flatMap((item) => [item, ...(item.children ?? [])]))
      .flatMap(({ href }) => href ?? []);
    return null;
  }
  renderToStaticMarkup(<Menu />);
  return hrefs;
}

describe.each(['RED', 'GED'])('quem abre cada endereço, no %s', (modoUso) => {
  it.each(PERFIS)('%s', (_nome, perfil, abre) => {
    for (const [regras, rotas] of ROTAS) {
      for (const rota of rotas) {
        const esperado = regras.some((regra) => abre.includes(regra)) ? (MUDARAM[rota] ?? null) : '/';
        expect([rota, destino(rota, { ...perfil, modoUso })]).toEqual([rota, esperado]);
      }
    }
  });

  it.each(PERFIS)('todo item do menu abre: %s', (_nome, perfil) => {
    const user = { ...perfil, modoUso };
    const permissoes = (perfil['permissoes'] ?? []) as readonly string[];
    const itens = itensDoMenu(user);

    expect(itens).toContain('/configuracoes');
    for (const href of itens) {
      expect([href, destino(href, user)]).toEqual([href, null]);
      if (SO_NO_GED.includes(href)) expect([href, modoUso]).toEqual([href, 'GED']);
      const permissao = PERMISSAO_DA_PAGINA[href];
      if (permissao && perfil['role'] === 'VIEWER') expect(permissoes).toContain(permissao);
    }
  });
});

it('administrador de uma instância sem departamentos abre todas as Configurações', () => {
  const user = {
    role: 'ADMIN', permissoesDaEmpresa: PERMISSOES_DA_EMPRESA, modoUso: 'GED', departamentos: [], selectedDepartmentId: null,
  };
  const semDepartamento = [...itensDoMenu(user), ...Object.keys(MUDARAM)].filter(
    (href) => !['/', '/portal'].includes(href),
  );
  const barrados = semDepartamento.filter((href) => destino(href, user) === '/selecionar-departamento');

  // Só as telas de trabalho pedem um Departamento ativo.
  expect(barrados).toEqual([
    '/documents',
    '/documents/arquivos',
    '/documents/upload',
    '/documents/classificar-documentos',
    '/documents/transferencias',
    '/documents/exclusoes-pendentes',
    '/documents/arquivos/arq-1',
  ]);
});

it('quem só gerencia departamentos, sem perfil em nenhum, chega à sua parte', () => {
  const user = {
    role: 'VIEWER', permissoesDaEmpresa: ['GERENCIAR_DEPARTAMENTOS'], modoUso: 'GED', departamentos: [],
    selectedDepartmentId: null,
  };

  expect(itensDoMenu(user)).toEqual(['/', '/portal', '/configuracoes', '/admin/departamentos', '/sobre']);
  expect(destino('/admin/departamentos', user)).toBeNull();
  expect(destino('/admin/users', user)).toBe('/');
  expect(destino('/', user)).toBe('/selecionar-departamento');
});

it('um endereço antigo leva direto ao novo e sem voltar', () => {
  const superAdmin = { role: 'SUPER_ADMIN' };
  for (const [antigo, novo] of Object.entries(MUDARAM)) {
    expect(destino(antigo, superAdmin)).toBe(novo);
    expect(destino(novo, superAdmin)).toBeNull();
  }
});

it('um endereço antigo mantém os parâmetros ao levar ao novo', () => {
  for (const [antigo, novo] of Object.entries(MUDARAM)) {
    const esperado = new URL(novo, 'http://ged.local');
    const url = desvio(`${antigo}?q=a%20b&pagina=2`, { role: 'SUPER_ADMIN' });
    expect(url?.pathname).toBe(esperado.pathname);
    expect(Object.fromEntries(url?.searchParams ?? [])).toEqual({
      ...Object.fromEntries(esperado.searchParams),
      q: 'a b',
      pagina: '2',
    });
  }
});

it('sem sessão, só o Portal abre; o resto leva ao login', () => {
  for (const rota of ROTAS.flatMap(([, rotas]) => rotas)) {
    expect([rota, destino(rota, null)]).toEqual([rota, rota === '/portal' ? null : '/login']);
  }
});
