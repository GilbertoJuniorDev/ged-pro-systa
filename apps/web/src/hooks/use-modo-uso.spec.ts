import { renderHook } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { useModoUso } from './use-modo-uso';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

const mockedUseSession = useSession as jest.Mock;

function sessaoComModo(modoUso: 'RED' | 'GED' | undefined) {
  mockedUseSession.mockReturnValue({
    data: { user: { role: 'VIEWER', modoUso } },
    status: 'authenticated',
  });
}

describe('useModoUso', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should expose RED when the session is in modo RED', () => {
    sessaoComModo('RED');

    const { result } = renderHook(() => useModoUso());

    expect(result.current.modoUso).toBe('RED');
    expect(result.current.isRed).toBe(true);
    expect(result.current.isGed).toBe(false);
  });

  it('should default to GED when the session has no modo de uso', () => {
    sessaoComModo(undefined);

    const { result } = renderHook(() => useModoUso());

    expect(result.current.modoUso).toBe('GED');
    expect(result.current.isGed).toBe(true);
  });

  it('should allow items without required modo in any modo', () => {
    sessaoComModo('RED');

    const { result } = renderHook(() => useModoUso());

    expect(result.current.permite(undefined)).toBe(true);
  });

  it('should refuse GED-only items when in modo RED', () => {
    sessaoComModo('RED');

    const { result } = renderHook(() => useModoUso());

    expect(result.current.permite('GED')).toBe(false);
    expect(result.current.permite(['RED', 'GED'])).toBe(true);
  });
});
