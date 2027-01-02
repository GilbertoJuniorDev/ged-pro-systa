/** @jest-environment node */
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest, type NextResponse } from 'next/server';
import { useSession } from 'next-auth/react';
import { PERMISSOES_DA_EMPRESA, type PermissaoDaEmpresa, type PermissaoDoDepartamento } from '@ged/types';
import { useNavSections } from '@/components/layout/use-nav-sections';
import { ComPerfil, perfilCom, TUDO_NO_DEPARTAMENTO } from '../test/perfil';
import middleware from './middleware';

// O `auth` só entrega a sessão ao handler: aqui o teste chama o handler com a sessão que quiser.
jest.mock('@/lib/auth', () => ({ auth: (handler: unknown) => handler }));
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));

/**
 * Quem abre cada endereço, pela permissão que o perfil dá. O Acervo abre a quem tem um Departamento
 * ativo, porque todo perfil deixa visualizar. Só muda quando uma regra de acesso muda:
 * lugar e nome de um item não dão nem tiram acesso.
 */
type Regra = 'TODOS' | 'ACERVO' | 'SUPER_ADMIN' | PermissaoDaEmpresa;

const ROTAS: ReadonlyArray<readonly [readonly Regra[], readonly string[]]> = [
  [
    ['TODOS'],
    [
      '/',
      '/convite',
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
      '/documents/avaliacao',
      '/documents/classificar-documentos',
      '/documents/dossies',
      '/documents/eliminacao',
      '/documents/eliminacao/lst-1',
      '/documents/exclusoes-pendentes',
      '/documents/lixeira',
      '/documents/recolhimento',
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
  [['CONSULTAR_AUDITORIA'], ['/admin/audit-logs']],
  [
    ['SUPER_ADMIN'],
    [
      '/admin',
      '/admin/assinatura',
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
  '/documents/avaliacao',
  '/documents/classificar-documentos',
  '/documents/eliminacao',
  '/documents/exclusoes-pendentes',
  '/documents/recolhimento',
  '/documents/temporalidade',
  '/documents/transferencias',
];
const PERMISSAO_DA_PAGINA: Readonly<Record<string, PermissaoDoDepartamento>> = {
  '/documents/avaliacao': 'TRANSFERIR_RECOLHER',
  '/documents/classificar-documentos': 'CLASSIFICAR',
  '/documents/exclusoes-pendentes': 'APROVAR_EXCLUSAO',
  '/documents/recolhimento': 'TRANSFERIR_RECOLHER',
  '/documents/lixeira': 'GERENCIAR_LIXEIRA',
  '/documents/transferencias': 'TRANSFERIR_RECOLHER',
  '/documents/upload': 'PROTOCOLAR',
};

const FIN = { id: 'dep-1', nome: 'Financeiro' };
const EM_NENHUM = { departamentoAtivo: null, temDepartamentos: false };

/** Quem trabalha no Financeiro, como a sessão guarda; o que pode nele; e as regras que cumpre. */
const PERFIS: readonly (readonly [
  string,
  Record<string, unknown>,
  readonly PermissaoDoDepartamento[],
  readonly Regra[],
])[] = [
  [
    'Super Admin',
    { superAdmin: true },
    TUDO_NO_DEPARTAMENTO,
    ['TODOS', 'ACERVO', 'SUPER_ADMIN', ...PERMISSOES_DA_EMPRESA],
  ],
  [
    'Administrador',
    { permissoesDaEmpresa: PERMISSOES_DA_EMPRESA },
    TUDO_NO_DEPARTAMENTO,
    ['TODOS', 'ACERVO', ...PERMISSOES_DA_EMPRESA],
  ],
  [
    'Administrador a quem tiraram usuários e departamentos',
    { permissoesDaEmpresa: ['EDITAR_CONFIGURACOES'] },
    TUDO_NO_DEPARTAMENTO,
    ['TODOS', 'ACERVO', 'EDITAR_CONFIGURACOES'],
  ],
  // Um perfil da empresa com uma permissão só: abre a sua parte e nenhuma outra.
  ...PERMISSOES_DA_EMPRESA.map(
    (codigo) =>
      [`Consulta com ${codigo}`, { permissoesDaEmpresa: [codigo] }, ['VISUALIZAR'], ['TODOS', 'ACERVO', codigo]] as const,
  ),
  ['Gestor documental', {}, TUDO_NO_DEPARTAMENTO, ['TODOS', 'ACERVO']],
  ['Consulta', {}, ['VISUALIZAR'], ['TODOS', 'ACERVO']],
];

/** Endereço completo para onde este usuário é mandado; `null` quando abre ali mesmo. */
function desvio(path: string, user: Record<string, unknown> | null): URL | null {
  const session = user && {
    user: { departamentoAtivo: FIN, temDepartamentos: true, ...user },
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
function itensDoMenu(user: Record<string, unknown>, permissoes: readonly PermissaoDoDepartamento[] = []): string[] {
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: { user: { departamentoAtivo: FIN, ...user } },
    status: 'authenticated',
  });
  let hrefs: string[] = [];
  function Menu() {
    hrefs = useNavSections()
      .flatMap(({ items }) => items.flatMap((item) => [item, ...(item.children ?? [])]))
      .flatMap(({ href }) => href ?? []);
    return null;
  }
  renderToStaticMarkup(
    <ComPerfil perfil={perfilCom([{ ...FIN, permissoes }])}>
      <Menu />
    </ComPerfil>,
  );
  return hrefs;
}

describe.each(['RED', 'GED'])('quem abre cada endereço, no %s', (modoUso) => {
  it.each(PERFIS)('%s', (_nome, perfil, _permissoes, abre) => {
    for (const [regras, rotas] of ROTAS) {
      for (const rota of rotas) {
        const esperado = regras.some((regra) => abre.includes(regra)) ? (MUDARAM[rota] ?? null) : '/';
        expect([rota, destino(rota, { ...perfil, modoUso })]).toEqual([rota, esperado]);
      }
    }
  });

  it.each(PERFIS)('todo item do menu abre: %s', (_nome, perfil, permissoes) => {
    const user = { ...perfil, modoUso };
    const itens = itensDoMenu(user, permissoes);

    expect(itens).toContain('/configuracoes');
    for (const href of itens) {
      expect([href, destino(href, user)]).toEqual([href, null]);
      if (SO_NO_GED.includes(href)) expect([href, modoUso]).toEqual([href, 'GED']);
      const permissao = PERMISSAO_DA_PAGINA[href];
      if (permissao) expect(permissoes).toContain(permissao);
      if (href === '/documents/eliminacao') {
        expect(permissoes.some((codigo) => ['MONTAR_ELIMINACAO', 'APROVAR_ELIMINACAO'].includes(codigo))).toBe(true);
      }
    }
  });
});

it('administrador de uma instância sem departamentos abre todas as Configurações', () => {
  const user = { permissoesDaEmpresa: PERMISSOES_DA_EMPRESA, modoUso: 'GED', ...EM_NENHUM };
  const barrados = ROTAS.flatMap(([, rotas]) => rotas).filter(
    (rota) => destino(rota, user) === '/selecionar-departamento',
  );

  // Só o Dashboard e as telas de trabalho pedem um Departamento ativo.
  expect(barrados).toEqual([
    '/',
    '/documents',
    '/documents/doc-1',
    '/documents/arquivos',
    '/documents/arquivos/arq-1',
    '/documents/avaliacao',
    '/documents/classificar-documentos',
    '/documents/dossies',
    '/documents/eliminacao',
    '/documents/eliminacao/lst-1',
    '/documents/exclusoes-pendentes',
    '/documents/lixeira',
    '/documents/recolhimento',
    '/documents/transferencias',
    '/documents/upload',
  ]);
});

it('quem só gerencia departamentos, sem perfil em nenhum, chega à sua parte', () => {
  const user = { permissoesDaEmpresa: ['GERENCIAR_DEPARTAMENTOS'], modoUso: 'GED', ...EM_NENHUM };

  expect(itensDoMenu(user)).toEqual(['/portal', '/configuracoes', '/admin/departamentos', '/sobre']);
  expect(destino('/admin/departamentos', user)).toBeNull();
  expect(destino('/admin/users', user)).toBe('/');
  expect(destino('/', user)).toBe('/selecionar-departamento');
  expect(destino('/documents', user)).toBe('/selecionar-departamento');
  expect(destino('/documents/classificacao', user)).toBe('/');
});

it('quem só consulta a Auditoria, sem perfil em nenhum departamento, chega a ela', () => {
  const user = { permissoesDaEmpresa: ['CONSULTAR_AUDITORIA'], modoUso: 'GED', ...EM_NENHUM };

  expect(itensDoMenu(user)).toEqual(['/portal', '/configuracoes', '/admin/audit-logs', '/sobre']);
  expect(destino('/admin/audit-logs', user)).toBeNull();
  expect(destino('/admin/logs', user)).toBe('/');
  expect(destino('/documents', user)).toBe('/selecionar-departamento');
});

it('quem não tem perfil nenhum só chega à seleção, que diz o que fazer, e ao Portal', () => {
  const user = { permissoesDaEmpresa: [], modoUso: 'GED', ...EM_NENHUM };

  for (const rota of ROTAS.flatMap(([, rotas]) => rotas)) {
    const esperado = ['/convite', '/portal', '/selecionar-departamento'].includes(rota) ? null : '/selecionar-departamento';
    expect([rota, destino(rota, user)]).toEqual([rota, esperado]);
  }
});

it('um endereço antigo leva direto ao novo e sem voltar', () => {
  const superAdmin = { superAdmin: true };
  for (const [antigo, novo] of Object.entries(MUDARAM)) {
    expect(destino(antigo, superAdmin)).toBe(novo);
    expect(destino(novo, superAdmin)).toBeNull();
  }
});

it('um endereço antigo mantém os parâmetros ao levar ao novo', () => {
  for (const [antigo, novo] of Object.entries(MUDARAM)) {
    const esperado = new URL(novo, 'http://ged.local');
    const url = desvio(`${antigo}?q=a%20b&pagina=2`, { superAdmin: true });
    expect(url?.pathname).toBe(esperado.pathname);
    expect(Object.fromEntries(url?.searchParams ?? [])).toEqual({
      ...Object.fromEntries(esperado.searchParams),
      q: 'a b',
      pagina: '2',
    });
  }
});

it('sem sessão, só o Portal e o Convite abrem; o resto leva ao login', () => {
  for (const rota of ROTAS.flatMap(([, rotas]) => rotas)) {
    expect([rota, destino(rota, null)]).toEqual([rota, ['/portal', '/convite'].includes(rota) ? null : '/login']);
  }
});
