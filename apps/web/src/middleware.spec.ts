/** @jest-environment node */
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest, type NextResponse } from 'next/server';
import middleware, { config } from './middleware';

// O `auth` só entrega a sessão ao handler: aqui o teste chama o handler com a sessão que quiser.
jest.mock('@/lib/auth', () => ({ auth: (handler: unknown) => handler }));

const isGuarded = (url: string) =>
  unstable_doesMiddlewareMatch({ config, nextConfig: {}, url });

describe('middleware: arquivos da marca', () => {
  it.each(['/brand/isotipo.png', '/brand/isotipo-branco.png', '/brand/logotipo-claro.svg'])(
    'should serve %s without login',
    (url) => {
      expect(isGuarded(url)).toBe(false);
    },
  );

  it.each([
    '/',
    '/documents',
    '/admin/users',
    '/selecionar-departamento',
    '/brand',
    '/brand/',
    '/brand/relatorio',
    '/brand/pagina/isotipo.png',
    '/brand/isotipo.png/editar',
    '/brandy/isotipo.png',
    '/documents/isotipo.png',
    '/documents/brand/isotipo.png',
  ])('should keep the login guard on %s', (url) => {
    expect(isGuarded(url)).toBe(true);
  });
});

describe('middleware: Convite', () => {
  const FIN = { id: 'dept-fin', nome: 'Financeiro' };

  it.each([
    ['nobody signed in', null],
    ['someone signed in', { user: { departamentoAtivo: FIN, temDepartamentos: true } }],
    ['someone still without a department', { user: { departamentoAtivo: null, temDepartamentos: false } }],
    ['a session that ended', { user: {}, error: 'RefreshTokenError' }],
  ])('should open the link with %s', (_caso, sessao) => {
    const req = Object.assign(new NextRequest('http://ged.local/convite'), { auth: sessao });
    const handler = middleware as unknown as (req: NextRequest) => NextResponse;

    expect(handler(req).headers.get('location')).toBeNull();
  });
});

describe('middleware: Departamento ativo', () => {
  const FIN = { id: 'dept-fin', nome: 'Financeiro' };

  const destino = (path: string, user: Record<string, unknown>): string | null => {
    const req = Object.assign(new NextRequest(`http://ged.local${path}`), { auth: { user } });
    const handler = middleware as unknown as (req: NextRequest) => NextResponse;
    const location = handler(req).headers.get('location');
    return location === null ? null : new URL(location).pathname;
  };

  it('should send a session without a valid department to the selection', () => {
    const user = {
      permissoesDaEmpresa: ['GERENCIAR_USUARIOS_PERFIS'], departamentoAtivo: null, temDepartamentos: true,
    };
    expect(destino('/documents', user)).toBe('/selecionar-departamento');
    expect(destino('/admin/users', user)).toBe('/selecionar-departamento');
  });

  it('should open the screens to who has a department, and the selection to anyone', () => {
    expect(destino('/documents', { departamentoAtivo: FIN, temDepartamentos: true })).toBeNull();
    expect(
      destino('/selecionar-departamento', { departamentoAtivo: null, temDepartamentos: false }),
    ).toBeNull();
  });

  it('should open only the links to items to who has a perfil only in an inactive departamento', () => {
    const user = {
      permissoesDaEmpresa: [], departamentoAtivo: null, temDepartamentos: false, veDepartamentoInativo: true,
    };
    const documento = '/documents/3f2504e0-4f89-41d3-9a0c-0305e82c3301';

    for (const path of [documento, '/documents?dossie=d1', '/documents?arquivo=a1']) expect(destino(path, user)).toBeNull();
    // O endereço antigo do Arquivo leva ao novo.
    expect(destino('/documents/arquivos/a1', user)).toBe('/documents');
    for (const path of ['/', '/documents', '/documents/upload', '/documents/lixeira', '/admin/users', '/configuracoes']) {
      expect([path, destino(path, user)]).toEqual([path, '/selecionar-departamento']);
    }
  });

  it.each([
    ['who only reads the Auditoria', ['CONSULTAR_AUDITORIA'], null],
    ['who has no perfil at all', [], '/selecionar-departamento'],
  ])('should open only the link to a Documento to %s, without a departamento', (_quem, permissoesDaEmpresa, auditoria) => {
    const user = { permissoesDaEmpresa, departamentoAtivo: null, temDepartamentos: false, veDepartamentoInativo: false };

    expect(destino('/documents/3f2504e0-4f89-41d3-9a0c-0305e82c3301', user)).toBeNull();
    for (const path of ['/', '/documents', '/documents?dossie=d1', '/documents?arquivo=a1', '/documents/upload', '/documents/lixeira']) {
      expect([path, destino(path, user)]).toEqual([path, '/selecionar-departamento']);
    }
    expect(destino('/admin/audit-logs', user)).toBe(auditoria);
  });

  it('should leave Configurações open to an admin of an instance without departments', () => {
    const user = {
      permissoesDaEmpresa: ['GERENCIAR_DEPARTAMENTOS'], departamentoAtivo: null, temDepartamentos: false,
    };
    expect(destino('/admin/departamentos', user)).toBeNull();
    expect(destino('/', user)).toBe('/selecionar-departamento');
  });
});
