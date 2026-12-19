import { render, screen } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { SystemVersionLink } from './system-version-link';

jest.mock('next/navigation', () => ({ usePathname: () => '/sobre' }));
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));

it.each([
  ['SUPER_ADMIN', true],
  ['ADMIN', true],
  ['VIEWER', false],
])('should offer Versão do Sistema only to who can open it: %s', (role, visible) => {
  (useSession as jest.Mock).mockReturnValue({ data: { user: { role } } });
  render(<SystemVersionLink />);

  const link = screen.queryByRole('link', { name: 'Versão do Sistema' });
  expect(link?.getAttribute('href') ?? null).toBe(visible ? '/admin/sobre' : null);
});
