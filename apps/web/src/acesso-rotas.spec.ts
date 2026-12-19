/** @jest-environment node */
import { NextRequest, type NextResponse } from 'next/server';
import middleware from './middleware';

// O `auth` só entrega a sessão ao handler: aqui o teste chama o handler com a sessão que quiser.
jest.mock('@/lib/auth', () => ({ auth: (handler: unknown) => handler }));

/**
 * Quem abre cada endereço. A tabela foi escrita antes da reorganização do menu (#55) e só muda
 * quando uma regra de acesso muda: lugar e nome de um item não dão nem tiram acesso.
 */
type Quem = 'todos' | 'modulo' | 'admin' | 'super';

const ROTAS: Readonly<Record<Quem, readonly string[]>> = {
  todos: ['/', '/portal', '/sobre', '/configuracoes/assinatura', '/selecionar-departamento'],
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
    '/admin/aparencia-portal',
    '/admin/aparencia-sistema',
    '/admin/departamentos',
    '/admin/empresa',
    '/admin/enderecamento',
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

const PERMISSOES = ['DOCUMENTS_DELETE', 'DOCUMENTS_APPROVE_DELETE', 'DOCUMENTS_CLASSIFY'];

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

/** Para onde o endereço manda este usuário; `null` quando abre ali mesmo. */
function destino(path: string, user: Record<string, unknown> | null): string | null {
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
  return location === null ? null : new URL(location).pathname;
}

describe.each(['RED', 'GED'])('quem abre cada endereço, no %s', (modoUso) => {
  it.each(PERFIS)('%s', (_nome, perfil, abre) => {
    for (const quem of Object.keys(ROTAS) as Quem[]) {
      for (const rota of ROTAS[quem]) {
        const esperado = abre.includes(quem) ? null : '/';
        expect([rota, destino(rota, { ...perfil, modoUso })]).toEqual([rota, esperado]);
      }
    }
  });
});

it('sem sessão, só o Portal abre; o resto leva ao login', () => {
  for (const rota of Object.values(ROTAS).flat()) {
    expect([rota, destino(rota, null)]).toEqual([rota, rota === '/portal' ? null : '/login']);
  }
});
