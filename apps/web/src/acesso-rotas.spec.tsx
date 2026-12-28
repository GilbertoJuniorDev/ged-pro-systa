/** @jest-environment node */
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest, type NextResponse } from 'next/server';
import { useSession } from 'next-auth/react';
import { useNavSections } from '@/components/layout/use-nav-sections';
import middleware from './middleware';

// O `auth` só entrega a sessão ao handler: aqui o teste chama o handler com a sessão que quiser.
jest.mock('@/lib/auth', () => ({ auth: (handler: unknown) => handler }));
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));

/**
 * Quem abre cada endereço. A tabela foi escrita antes da reorganização do menu (#55) e só muda
 * quando uma regra de acesso muda: lugar e nome de um item não dão nem tiram acesso.
 */
type Quem = 'todos' | 'modulo' | 'admin' | 'super';

const ROTAS: Readonly<Record<Quem, readonly string[]>> = {
  todos: [
    '/',
    '/portal',
    '/sobre',
    '/configuracoes', // nova no #55: substitui /admin/settings e mostra a cada um só o que já abria
    '/configuracoes/assinatura',
    '/selecionar-departamento',
  ],
  modulo: [
    '/documents',
    '/documents/doc-1',
    '/documents/arquivos',
    '/documents/arquivos/arq-1',
    '/documents/classificacao',
    '/documents/classificar-documentos',
    '/documents/dossies',
    '/documents/exclusoes-pendentes',
    '/documents/lixeira',
    '/documents/temporalidade',
    '/documents/transferencias',
    '/documents/upload',
  ],
  admin: [
    '/admin/aparencia', // nova no #74: as duas telas antigas numa só, para quem as abria
    '/admin/aparencia-portal',
    '/admin/aparencia-sistema',
    '/admin/departamentos',
    '/admin/empresa',
    '/admin/enderecamento',
    '/admin/perfis', // nova no #80
    '/admin/plano-classificacao',
    '/admin/settings',
    '/admin/sobre',
    '/admin/tipos-documentais',
    '/admin/users',
    '/admin/users/new',
    '/admin/users/usr-1',
  ],
  super: [
    '/admin/assinatura',
    '/admin/audit-logs',
    '/admin/logs',
    '/admin/modulos',
    '/admin/permissoes',
  ],
};

/** Endereços antigos: quem os abria chega ao novo; os outros continuam barrados. */
const MUDARAM: Readonly<Record<string, string>> = {
  '/admin/aparencia-portal': '/admin/aparencia?aba=portal',
  '/admin/aparencia-sistema': '/admin/aparencia',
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

const PERFIS: readonly (readonly [string, Record<string, unknown>, readonly Quem[]])[] = [
  ['SUPER_ADMIN', { role: 'SUPER_ADMIN' }, ['todos', 'modulo', 'admin', 'super']],
  ['ADMIN', { role: 'ADMIN' }, ['todos', 'modulo', 'admin']],
  [
    'VIEWER com módulo e permissões',
    { role: 'VIEWER', modulos: ['documentos'], permissoes: PERMISSOES },
    ['todos', 'modulo'],
  ],
  ['VIEWER com módulo, sem permissões', { role: 'VIEWER', modulos: ['documentos'] }, ['todos', 'modulo']],
  ['VIEWER com permissões, sem módulo', { role: 'VIEWER', permissoes: PERMISSOES }, ['todos']],
  ['VIEWER sem módulo nem permissões', { role: 'VIEWER' }, ['todos']],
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
    for (const quem of Object.keys(ROTAS) as Quem[]) {
      for (const rota of ROTAS[quem]) {
        const esperado = abre.includes(quem) ? (MUDARAM[rota] ?? null) : '/';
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
  const user = { role: 'ADMIN', modoUso: 'GED', departamentos: [], selectedDepartmentId: null };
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
    const url = desvio(`${antigo}?q=a%20b&pagina=2`, { role: 'ADMIN' });
    expect(url?.pathname).toBe(esperado.pathname);
    expect(Object.fromEntries(url?.searchParams ?? [])).toEqual({
      ...Object.fromEntries(esperado.searchParams),
      q: 'a b',
      pagina: '2',
    });
  }
});

it('sem sessão, só o Portal abre; o resto leva ao login', () => {
  for (const rota of Object.values(ROTAS).flat()) {
    expect([rota, destino(rota, null)]).toEqual([rota, rota === '/portal' ? null : '/login']);
  }
});
