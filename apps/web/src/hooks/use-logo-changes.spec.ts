import { act, renderHook } from '@testing-library/react';
import { useLogoChanges } from './use-logo-changes';

const makeFile = (name: string) => new File(['binario'], name, { type: 'image/png' });

describe('useLogoChanges', () => {
  let created: string[];
  let revoked: unknown[];

  beforeEach(() => {
    created = [];
    revoked = [];
    global.URL.createObjectURL = jest.fn(() => {
      const url = `blob:mock/${created.length + 1}`;
      created.push(url);
      return url;
    });
    global.URL.revokeObjectURL = jest.fn((url: string) => void revoked.push(url));
  });

  it('começa sem mudanças nem prévia', () => {
    const { result } = renderHook(() => useLogoChanges());

    expect(result.current).toMatchObject({ changes: {}, previews: {}, isDirty: false });
  });

  it('trocar o arquivo de um fundo revoga só a URL anterior dele', () => {
    const { result } = renderHook(() => useLogoChanges());

    act(() => result.current.change('light', makeFile('a.png')));
    act(() => result.current.change('dark', makeFile('escuro.png')));
    act(() => result.current.change('light', makeFile('b.png')));

    expect(revoked).toStrictEqual([created[0]]);
    expect(result.current.previews).toEqual({ light: created[2], dark: created[1] });
  });

  it('marcar para remover tira a prévia e continua sendo uma mudança', () => {
    const { result } = renderHook(() => useLogoChanges());

    act(() => result.current.change('light', makeFile('a.png')));
    act(() => result.current.change('light', null));

    expect(revoked).toStrictEqual([created[0]]);
    expect(result.current.previews.light).toBeUndefined();
    expect(result.current.changes.light).toBeNull();
    expect(result.current.isDirty).toBe(true);
  });

  it('desfazer revoga a URL uma vez só, mesmo saindo da tela depois', () => {
    const { result, unmount } = renderHook(() => useLogoChanges());

    act(() => result.current.change('light', makeFile('a.png')));
    act(() => result.current.discard(['light', 'dark']));
    expect(result.current.isDirty).toBe(false);
    unmount();

    expect(revoked).toStrictEqual([created[0]]);
  });

  it('sair da tela revoga o que ficou pendente nos dois fundos', () => {
    const { result, unmount } = renderHook(() => useLogoChanges());

    act(() => result.current.change('light', makeFile('a.png')));
    act(() => result.current.change('dark', makeFile('b.png')));
    unmount();

    expect(revoked).toStrictEqual(created);
  });
});
