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

describe('middleware: Departamento ativo', () => {
  const FIN = { id: 'dept-fin', nome: 'Financeiro' };
  const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };

  const destino = (path: string, user: Record<string, unknown>): string | null => {
    const req = Object.assign(new NextRequest(`http://ged.local${path}`), {
      auth: { user: { modulos: ['documentos'], ...user } },
    });
    const handler = middleware as unknown as (req: NextRequest) => NextResponse;
    const location = handler(req).headers.get('location');
    return location === null ? null : new URL(location).pathname;
  };

  it('should send a session without a valid department to the selection', () => {
    const departamentos = [FIN, RH];
    for (const selectedDepartmentId of [null, undefined, 'dept-inativado']) {
      const user = { role: 'ADMIN', departamentos, selectedDepartmentId };
      expect(destino('/documents', user)).toBe('/selecionar-departamento');
      expect(destino('/admin/users', user)).toBe('/selecionar-departamento');
    }
  });

  it('should open the screens to who has a department, and the selection to anyone', () => {
    const user = { role: 'VIEWER', departamentos: [FIN], selectedDepartmentId: FIN.id };
    expect(destino('/documents', user)).toBeNull();
    expect(destino('/selecionar-departamento', { role: 'VIEWER', departamentos: [] })).toBeNull();
  });

  it('should leave Configurações open to an admin of an instance without departments', () => {
    const user = { role: 'ADMIN', permissoesDaEmpresa: ['GERENCIAR_DEPARTAMENTOS'], departamentos: [] };
    expect(destino('/admin/departamentos', user)).toBeNull();
    expect(destino('/', user)).toBe('/selecionar-departamento');
  });
});
