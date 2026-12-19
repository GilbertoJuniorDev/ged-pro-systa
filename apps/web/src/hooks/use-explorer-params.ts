'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { DOCUMENT_FASE, FILTRO_VALIDADE, NIVEL_ACESSO } from '@ged/types';
import type { DocumentFase, FiltroValidade, NivelAcesso } from '@ged/types';

export type ExplorerView = 'arquivos' | 'dossies' | 'documentos' | 'avulsos';
export type AvulsosView = 'documentos' | 'dossies';

/** Filtro do indicador Confidenciais: Restritos e Sigilosos. */
export const CONFIDENCIAIS = 'CONFIDENCIAIS';

export interface ExplorerParams {
  readonly view: ExplorerView;
  readonly q: string;
  readonly arquivo?: string;
  readonly dossie?: string;
  readonly page: number;
  readonly status: string;
  readonly fase: DocumentFase | '';
  readonly conf: NivelAcesso | typeof CONFIDENCIAIS | '';
  readonly classe: string;
  readonly validade: FiltroValidade | '';
  /** Filtro por Dossiê da lista de Documentos; `dossie` é entrar no Dossiê. */
  readonly filtroDossie: string;
  readonly avulsos: AvulsosView;
}

export type ExplorerMode = 'arquivo-drill' | 'dossie-drill' | 'view';

type ParamPatch = Partial<Record<keyof ExplorerParams, string | number | undefined>>;

const VALID_VIEWS: readonly ExplorerView[] = ['arquivos', 'dossies', 'documentos', 'avulsos'];

const NIVEIS = [...Object.values(NIVEL_ACESSO), CONFIDENCIAIS] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BUSCA_MAX = 200; // limite da API

// Filtros da lista: um valor inválido no endereço vale como nenhum, em vez de quebrar a tela.
const FILTROS = ['fase', 'conf', 'classe', 'validade', 'filtroDossie'] as const;

function umDe<T extends string>(valores: readonly T[], raw: string | null): T | '' {
  return valores.find((valor) => valor === raw) ?? '';
}

const uuid = (raw: string | null): string => (raw !== null && UUID.test(raw) ? raw : '');

function isDefault(key: keyof ExplorerParams, value: string | number | undefined): boolean {
  if (value === undefined || value === '') return true;
  if (key === 'view' && value === 'arquivos') return true;
  if (key === 'avulsos' && value === 'documentos') return true;
  if (key === 'page' && value === 1) return true;
  return false;
}

export function useExplorerParams(): {
  params: ExplorerParams;
  mode: ExplorerMode;
  setParams: (patch: ParamPatch, opts?: { mode: 'push' | 'replace' }) => void;
  /** O endereço que `setParams` abriria, para links. */
  hrefFor: (patch: ParamPatch) => string;
  setTab: (view: ExplorerView) => void;
  drillArquivo: (arquivoId: string) => void;
  drillDossie: (arquivoId: string | undefined, dossieId: string) => void;
  goToRoot: (view?: ExplorerView) => void;
} {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const rawView = searchParams.get('view');
  const view: ExplorerView = VALID_VIEWS.includes(rawView as ExplorerView)
    ? (rawView as ExplorerView)
    : 'arquivos';
  const rawAvulsos = searchParams.get('avulsos');
  const avulsos: AvulsosView = rawAvulsos === 'dossies' ? 'dossies' : 'documentos';
  const rawPage = Number(searchParams.get('page'));

  const params: ExplorerParams = {
    view,
    q: (searchParams.get('q') ?? '').slice(0, BUSCA_MAX),
    arquivo: searchParams.get('arquivo') ?? undefined,
    dossie: searchParams.get('dossie') ?? undefined,
    page: Number.isSafeInteger(rawPage) && rawPage >= 1 ? rawPage : 1,
    status: searchParams.get('status') ?? '',
    fase: umDe(Object.values(DOCUMENT_FASE), searchParams.get('fase')),
    conf: umDe(NIVEIS, searchParams.get('conf')),
    classe: uuid(searchParams.get('classe')),
    validade: umDe(Object.values(FILTRO_VALIDADE), searchParams.get('validade')),
    filtroDossie: uuid(searchParams.get('filtroDossie')),
    avulsos,
  };

  const mode: ExplorerMode = params.dossie ? 'dossie-drill' : params.arquivo ? 'arquivo-drill' : 'view';

  function hrefFor(patch: ParamPatch): string {
    const next = new URLSearchParams(searchParams.toString());
    next.delete('depto'); // filtro de links antigos: o departamento vem da Tarja
    for (const key of FILTROS) if (params[key] === '') next.delete(key);
    for (const key of Object.keys(patch) as (keyof ExplorerParams)[]) {
      const value = patch[key];
      if (isDefault(key, value)) {
        next.delete(key);
      } else {
        next.set(key, String(value));
      }
    }
    const qs = next.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  }

  function setParams(patch: ParamPatch, opts: { mode: 'push' | 'replace' } = { mode: 'replace' }): void {
    const url = hrefFor(patch);
    if (opts.mode === 'push') {
      router.push(url);
    } else {
      router.replace(url, { scroll: false });
    }
  }

  function setTab(nextView: ExplorerView): void {
    setParams(
      {
        view: nextView,
        arquivo: undefined,
        dossie: undefined,
        page: undefined,
        status: undefined,
        fase: undefined,
        conf: undefined,
        classe: undefined,
        validade: undefined,
        filtroDossie: undefined,
        avulsos: undefined,
      },
      { mode: 'push' },
    );
  }

  function drillArquivo(arquivoId: string): void {
    setParams({ arquivo: arquivoId, dossie: undefined, page: undefined }, { mode: 'push' });
  }

  function drillDossie(arquivoId: string | undefined, dossieId: string): void {
    setParams({ arquivo: arquivoId, dossie: dossieId, page: undefined }, { mode: 'push' });
  }

  function goToRoot(nextView?: ExplorerView): void {
    setParams(
      { view: nextView ?? params.view, arquivo: undefined, dossie: undefined, page: undefined },
      { mode: 'push' },
    );
  }

  return { params, mode, setParams, hrefFor, setTab, drillArquivo, drillDossie, goToRoot };
}
