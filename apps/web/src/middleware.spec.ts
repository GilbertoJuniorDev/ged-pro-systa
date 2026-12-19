/** @jest-environment node */
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { config } from './middleware';

// Só o `matcher` interessa aqui: o que ele deixa de fora é servido sem passar pelo login.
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
