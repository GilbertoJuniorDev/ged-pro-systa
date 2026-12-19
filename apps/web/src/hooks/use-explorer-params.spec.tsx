import { renderHook } from '@testing-library/react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useExplorerParams } from './use-explorer-params';

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
  usePathname: jest.fn(),
  useSearchParams: jest.fn(),
}));

const mockedUseRouter = useRouter as jest.Mock;
const mockedUsePathname = usePathname as jest.Mock;
const mockedUseSearchParams = useSearchParams as jest.Mock;

const push = jest.fn();
const replace = jest.fn();

function setup(search: string): void {
  mockedUseRouter.mockReturnValue({ push, replace });
  mockedUsePathname.mockReturnValue('/documents');
  mockedUseSearchParams.mockReturnValue(new URLSearchParams(search));
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('useExplorerParams — defaults and parsing', () => {
  it('defaults to the arquivos view, page 1 and empty filters when the URL is bare', () => {
    setup('');
    const { result } = renderHook(() => useExplorerParams());

    expect(result.current.params).toEqual({
      view: 'arquivos',
      q: '',
      arquivo: undefined,
      dossie: undefined,
      page: 1,
      status: '',
      fase: '',
      conf: '',
      classe: '',
      validade: '',
      filtroDossie: '',
      avulsos: 'documentos',
    });
    expect(result.current.mode).toBe('view');
  });

  it('falls back to arquivos for an unknown view value', () => {
    setup('view=bogus');
    const { result } = renderHook(() => useExplorerParams());
    expect(result.current.params.view).toBe('arquivos');
  });

  it('ignores a non-numeric or zero page and falls back to 1', () => {
    setup('page=0');
    const { result } = renderHook(() => useExplorerParams());
    expect(result.current.params.page).toBe(1);
  });

  it('reads q and every valid filter', () => {
    setup('q=contrato&status=ABERTO&fase=CORRENTE&conf=RESTRITO&classe=b7f1a1de-0000-4000-8000-000000000001&validade=VENCIDOS&filtroDossie=b7f1a1de-0000-4000-8000-000000000002');
    const { result } = renderHook(() => useExplorerParams());
    expect(result.current.params).toMatchObject({
      q: 'contrato',
      status: 'ABERTO',
      fase: 'CORRENTE',
      conf: 'RESTRITO',
      classe: 'b7f1a1de-0000-4000-8000-000000000001',
      validade: 'VENCIDOS',
      filtroDossie: 'b7f1a1de-0000-4000-8000-000000000002',
    });
  });

  it('treats an invalid filter in a shared address as no filter, and drops it from the next ones', () => {
    setup('view=documentos&validade=ontem&fase=X&conf=secreto&classe=1&filtroDossie=abc&page=2.5');
    const { result } = renderHook(() => useExplorerParams());

    expect(result.current.params).toMatchObject({
      validade: '', fase: '', conf: '', classe: '', filtroDossie: '', page: 1,
    });
    expect(result.current.hrefFor({ validade: 'VENCIDOS', page: undefined })).toBe(
      '/documents?view=documentos&validade=VENCIDOS',
    );
  });

  it('cuts a search longer than the API accepts', () => {
    setup(`q=${'a'.repeat(300)}`);
    const { result } = renderHook(() => useExplorerParams());
    expect(result.current.params.q).toHaveLength(200);
  });
});

describe('useExplorerParams — drill-down precedence', () => {
  it('resolves mode "view" when neither arquivo nor dossie is present', () => {
    setup('view=dossies');
    const { result } = renderHook(() => useExplorerParams());
    expect(result.current.mode).toBe('view');
  });

  it('resolves mode "arquivo-drill" when only arquivo is present', () => {
    setup('arquivo=arquivo-1');
    const { result } = renderHook(() => useExplorerParams());
    expect(result.current.mode).toBe('arquivo-drill');
  });

  it('resolves mode "dossie-drill" when dossie is present, even alongside arquivo', () => {
    setup('arquivo=arquivo-1&dossie=dossie-1');
    const { result } = renderHook(() => useExplorerParams());
    expect(result.current.mode).toBe('dossie-drill');
  });
});

describe('useExplorerParams — setParams', () => {
  it('replaces by default without adding a history entry', () => {
    setup('');
    const { result } = renderHook(() => useExplorerParams());

    result.current.setParams({ q: 'contrato' });

    expect(replace).toHaveBeenCalledWith('/documents?q=contrato', { scroll: false });
    expect(push).not.toHaveBeenCalled();
  });

  it('strips default values instead of writing them to the URL', () => {
    setup('q=old');
    const { result } = renderHook(() => useExplorerParams());

    result.current.setParams({ q: '', page: 1, view: 'arquivos', avulsos: 'documentos' });

    expect(replace).toHaveBeenCalledWith('/documents', { scroll: false });
  });

  it('pushes when explicitly asked to', () => {
    setup('');
    const { result } = renderHook(() => useExplorerParams());

    result.current.setParams({ status: 'ABERTO' }, { mode: 'push' });

    expect(push).toHaveBeenCalledWith('/documents?status=ABERTO');
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('useExplorerParams — old link with ?depto=', () => {
  it('ignores the department of the link and drops it from the next URLs', () => {
    setup('view=documentos&depto=dept-1');
    const { result } = renderHook(() => useExplorerParams());

    expect(result.current.params).not.toHaveProperty('depto');
    result.current.setParams({ page: 2 });
    expect(replace).toHaveBeenCalledWith('/documents?view=documentos&page=2', { scroll: false });
  });
});

describe('useExplorerParams — setTab', () => {
  it('clears drill-down and filters but preserves q, and pushes', () => {
    setup('q=contrato&depto=dept-1&arquivo=a1&dossie=d1&page=3&status=ABERTO&fase=CORRENTE&conf=RESTRITO&classe=c1');
    const { result } = renderHook(() => useExplorerParams());

    result.current.setTab('dossies');

    expect(push).toHaveBeenCalledWith('/documents?q=contrato&view=dossies');
  });

  it('omits view=arquivos since it is the default', () => {
    setup('view=dossies&dossie=d1');
    const { result } = renderHook(() => useExplorerParams());

    result.current.setTab('arquivos');

    expect(push).toHaveBeenCalledWith('/documents');
  });
});

describe('useExplorerParams — drillArquivo / drillDossie / goToRoot', () => {
  it('drillArquivo sets arquivo, clears dossie and page, and pushes', () => {
    setup('dossie=old-dossie&page=2');
    const { result } = renderHook(() => useExplorerParams());

    result.current.drillArquivo('arquivo-1');

    expect(push).toHaveBeenCalledWith('/documents?arquivo=arquivo-1');
  });

  it('drillDossie sets both arquivo and dossie and pushes', () => {
    setup('');
    const { result } = renderHook(() => useExplorerParams());

    result.current.drillDossie('arquivo-1', 'dossie-1');

    expect(push).toHaveBeenCalledWith('/documents?arquivo=arquivo-1&dossie=dossie-1');
  });

  it('drillDossie without an arquivoId omits it (avulso dossiê)', () => {
    setup('');
    const { result } = renderHook(() => useExplorerParams());

    result.current.drillDossie(undefined, 'dossie-1');

    expect(push).toHaveBeenCalledWith('/documents?dossie=dossie-1');
  });

  it('goToRoot clears arquivo, dossie and page while keeping the current view', () => {
    setup('view=dossies&arquivo=a1&dossie=d1&page=3');
    const { result } = renderHook(() => useExplorerParams());

    result.current.goToRoot();

    expect(push).toHaveBeenCalledWith('/documents?view=dossies');
  });
});
