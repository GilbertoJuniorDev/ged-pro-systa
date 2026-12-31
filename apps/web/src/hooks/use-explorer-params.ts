'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ARQUIVO_STATUS, DOCUMENT_FASE, FILTRO_VALIDADE, NIVEL_ACESSO } from '@ged/types';
import type { ArquivoStatus, DocumentFase, FiltroValidade, NivelAcesso } from '@ged/types';

export type ExplorerView = 'arquivos' | 'dossies' | 'documentos' | 'avulsos';
export type AvulsosView = 'documentos' | 'dossies';

/** Filtro do indicador Confidenciais: Restritos e Sigilosos. */
export const CONFIDENCIAIS = 'CONFIDENCIAIS';

export interface ExplorerParams {
  readonly view: ExplorerView;
  /** Busca da lista aberta. Cada nível (aba, Arquivo, Dossiê) tem a sua no endereço. */
  readonly q: string;
  readonly arquivo?: string;
  readonly dossie?: string;
  readonly page: number;
  /** De Arquivos ou de Dossiês: os dois são Abertos ou Encerrados. */
  readonly status: ArquivoStatus | '';
  readonly ano: string;
  /** Local do Endereçamento, com os sublocais. */
  readonly local: string;
  /** Filtro por Arquivo da lista de Dossiês; `arquivo` é entrar no Arquivo. */
  readonly filtroArquivo: string;
  readonly fase: DocumentFase | '';
  readonly conf: NivelAcesso | typeof CONFIDENCIAIS | '';
  readonly classe: string;
  readonly validade: FiltroValidade | '';
  /** Filtro por Dossiê da lista de Documentos; `dossie` é entrar no Dossiê. */
  readonly filtroDossie: string;
  /** Em Transferências: só os aptos. É o endereço que o Dashboard abre. */
  readonly aptos: '1' | '';
  readonly avulsos: AvulsosView;
}

export type ExplorerMode = 'arquivo-drill' | 'dossie-drill' | 'view';

type ParamPatch = Partial<Record<keyof ExplorerParams, string | number | undefined>>;

const VALID_VIEWS: readonly ExplorerView[] = ['arquivos', 'dossies', 'documentos', 'avulsos'];

const NIVEIS = [...Object.values(NIVEL_ACESSO), CONFIDENCIAIS] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BUSCA_MAX = 200; // limite da API

// Filtros da lista: um valor inválido no endereço vale como nenhum, em vez de quebrar a tela.
const FILTROS = [
  'status',
  'ano',
  'local',
  'filtroArquivo',
  'fase',
  'conf',
  'classe',
  'validade',
  'filtroDossie',
  'aptos',
] as const;

function umDe<T extends string>(valores: readonly T[], raw: string | null): T | '' {
  return valores.find((valor) => valor === raw) ?? '';
}

// A busca de dentro de um item é dele: entrar começa sem busca, e voltar acha a da lista de antes.
const CHAVE_DA_BUSCA = {
  view: 'q',
  'arquivo-drill': 'qArquivo',
  'dossie-drill': 'qDossie',
} as const satisfies Record<ExplorerMode, string>;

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
  /** O endereço que `setParams` abriria, para links. `path` leva os mesmos filtros a outra tela. */
  hrefFor: (patch: ParamPatch, path?: string) => string;
  setTab: (view: ExplorerView) => void;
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

  const arquivo = searchParams.get('arquivo') ?? undefined;
  const dossie = searchParams.get('dossie') ?? undefined;
  const mode: ExplorerMode = dossie ? 'dossie-drill' : arquivo ? 'arquivo-drill' : 'view';

  const params: ExplorerParams = {
    view,
    q: (searchParams.get(CHAVE_DA_BUSCA[mode]) ?? '').slice(0, BUSCA_MAX),
    arquivo,
    dossie,
    page: Number.isSafeInteger(rawPage) && rawPage >= 1 ? rawPage : 1,
    status: umDe(Object.values(ARQUIVO_STATUS), searchParams.get('status')),
    ano: /^[12]\d{3}$/.exec(searchParams.get('ano') ?? '')?.[0] ?? '',
    local: uuid(searchParams.get('local')),
    filtroArquivo: uuid(searchParams.get('filtroArquivo')),
    fase: umDe(Object.values(DOCUMENT_FASE), searchParams.get('fase')),
    conf: umDe(NIVEIS, searchParams.get('conf')),
    classe: uuid(searchParams.get('classe')),
    validade: umDe(Object.values(FILTRO_VALIDADE), searchParams.get('validade')),
    filtroDossie: uuid(searchParams.get('filtroDossie')),
    aptos: searchParams.get('aptos') === '1' ? '1' : '',
    avulsos,
  };

  function hrefFor(patch: ParamPatch, path = pathname): string {
    const next = new URLSearchParams(searchParams.toString());
    next.delete('depto'); // filtro de links antigos: o departamento vem da Tarja
    for (const key of FILTROS) if (params[key] === '') next.delete(key);
    // Outro Arquivo ou Dossiê, ou nenhum: a busca feita dentro do atual não vale mais.
    if ('arquivo' in patch && patch.arquivo !== arquivo) next.delete(CHAVE_DA_BUSCA['arquivo-drill']);
    if ('dossie' in patch && patch.dossie !== dossie) next.delete(CHAVE_DA_BUSCA['dossie-drill']);
    for (const key of Object.keys(patch) as (keyof ExplorerParams)[]) {
      const value = patch[key];
      const chave = key === 'q' ? CHAVE_DA_BUSCA[mode] : key;
      if (isDefault(key, value)) {
        next.delete(chave);
      } else {
        next.set(chave, String(value));
      }
    }
    const qs = next.toString();
    return qs ? `${path}?${qs}` : path;
  }

  function setParams(patch: ParamPatch, opts: { mode: 'push' | 'replace' } = { mode: 'replace' }): void {
    const url = hrefFor(patch);
    if (opts.mode === 'push') {
      router.push(url);
    } else {
      // Filtro, busca e página mudam só o endereço, sem navegar. `router.replace` com
      // `scroll: false` voltava ao topo e levava o foco ao <main> quando o Next reaproveitava
      // uma página pré-carregada sem os filtros, porque nesse caminho ele ignora a opção.
      window.history.replaceState(null, '', url);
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
        ano: undefined,
        local: undefined,
        filtroArquivo: undefined,
        fase: undefined,
        conf: undefined,
        classe: undefined,
        validade: undefined,
        filtroDossie: undefined,
        aptos: undefined,
        avulsos: undefined,
      },
      { mode: 'push' },
    );
  }

  function goToRoot(nextView?: ExplorerView): void {
    setParams(
      { view: nextView ?? params.view, arquivo: undefined, dossie: undefined, page: undefined },
      { mode: 'push' },
    );
  }

  return { params, mode, setParams, hrefFor, setTab, goToRoot };
}
