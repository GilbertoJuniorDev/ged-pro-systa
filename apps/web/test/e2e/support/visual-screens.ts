import type { ModoUso } from '@ged/types';
import type { ThemeMode } from '@ged/utils';

/**
 * Parte pura do harness de verificação visual (sem Playwright), para ser testável no Jest:
 * catálogo de telas, nomes e resumo do axe. `visual-check.ts` dirige o navegador.
 */

/** Itens que as rotas de detalhe precisam; os ids vêm da API (ver `visual-items.ts`). */
export type ItemId = 'documentoId' | 'arquivoId' | 'dossieId' | 'usuarioId' | 'listagemId';
export type ItemIds = Partial<Record<ItemId, string>>;

export interface VisualScreen {
  /** Usado nos nomes dos arquivos gerados. Não leva o id do item: é igual em todo banco. */
  readonly name: string;
  /** Rota; `[documentoId]` e afins são trocados por um item existente. */
  readonly path: string;
  readonly requiresAuth: boolean;
}

export interface AxeViolationLike {
  id: string;
  impact?: string | null;
  help: string;
  nodes: { target: unknown[] }[];
}

export interface ViolationSummary {
  rule: string;
  impact: string | null;
  help: string;
  count: number;
  targets: string[];
}

/** Toda página do app tem de estar aqui: `visual-screens.spec.ts` compara com `src/app`. */
const ROUTES = [
  '/login',
  '/reset-password',
  '/reset-password#token=visual',
  '/convite',
  '/sessao-expirada',
  '/portal',
  '/selecionar-departamento',
  '/',
  '/documents',
  '/documents?view=dossies',
  '/documents?view=documentos',
  '/documents?view=documentos&validade=VENCIDOS',
  '/documents?view=avulsos',
  '/documents?view=avulsos&avulsos=dossies',
  '/documents?arquivo=[arquivoId]',
  '/documents?dossie=[dossieId]',
  '/documents/[documentoId]',
  '/documents/arquivos',
  '/documents/avaliacao',
  '/documents/avaliacao?aba=recolhimento',
  '/documents/avaliacao?aba=enviados',
  '/documents/classificacao',
  '/documents/classificar-documentos',
  '/documents/dossies',
  '/documents/eliminacao',
  '/documents/eliminacao/[listagemId]',
  '/documents/exclusoes-pendentes',
  '/documents/lixeira',
  '/documents/recolhimento',
  '/documents/temporalidade',
  '/documents/transferencias',
  '/documents/upload',
  '/admin/aparencia',
  '/admin/aparencia?aba=portal',
  '/admin/assinatura',
  '/admin/audit-logs',
  '/admin/departamentos',
  '/admin/empresa',
  '/admin/empresa?aba=modo-uso',
  '/admin/empresa?aba=comissao',
  '/admin/enderecamento',
  '/admin/logs',
  '/admin/perfis',
  '/admin/tipos-documentais',
  '/admin/users',
  '/admin/users/new',
  '/admin/users/[usuarioId]',
  '/configuracoes',
  '/configuracoes/assinatura',
  '/sobre',
] as const;

const PUBLIC_PATH = /^\/(login|reset-password|convite|sessao-expirada|portal)(?=$|[/?])/;

function toScreen(path: string): VisualScreen {
  const slug = path
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return { name: slug === '' ? 'home' : slug, path, requiresAuth: !PUBLIC_PATH.test(path) };
}

export const SCREENS: readonly VisualScreen[] = ROUTES.map(toScreen);

/** Separa uma lista do ambiente (`a, b`) sem entradas vazias. */
export function splitList(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/**
 * Telas pedidas em VISUAL_ROUTES; vazio = todas. `*` no fim pega todas as do catálogo com
 * aquele começo; rota fora do catálogo também vale (ex.: uma combinação de filtros).
 */
export function selectScreens(raw: string | undefined): VisualScreen[] {
  const routes = splitList(raw);
  if (routes.length === 0) return [...SCREENS];

  const picked = routes.flatMap((route) => {
    if (!route.startsWith('/')) {
      throw new Error(
        `VISUAL_ROUTES: "${route}" não começa com "/". No Git Bash, exporte MSYS_NO_PATHCONV=1.`,
      );
    }
    if (!route.endsWith('*')) return [toScreen(route)];
    const matches = SCREENS.filter((screen) => screen.path.startsWith(route.slice(0, -1)));
    if (matches.length === 0) throw new Error(`VISUAL_ROUTES: nenhuma tela começa com "${route}".`);
    return matches;
  });
  return [...new Map(picked.map((screen) => [screen.path, screen])).values()];
}

/** Troca `[documentoId]` etc. pelos itens encontrados e diz quais faltaram. */
export function resolvePath(
  path: string,
  ids: ItemIds,
): { readonly path: string; readonly missing: ItemId[] } {
  const missing: ItemId[] = [];
  const resolved = path.replace(
    /\[(documentoId|arquivoId|dossieId|usuarioId|listagemId)\]/g,
    (placeholder, item: ItemId) => {
      const id = ids[item];
      if (id === undefined) missing.push(item);
      return id ?? placeholder;
    },
  );
  return { path: resolved, missing };
}

export function captureFileName(capture: {
  readonly screen: string;
  readonly mode: ModoUso;
  readonly width: number;
  readonly theme: ThemeMode;
}): string {
  return `${capture.screen}--${capture.mode.toLowerCase()}--${capture.width}--${capture.theme}.png`;
}

/** Resume o resultado do axe em algo legível no relatório (uma linha por regra). */
export function summarizeViolations(violations: readonly AxeViolationLike[]): ViolationSummary[] {
  return violations.map((violation) => ({
    rule: violation.id,
    impact: violation.impact ?? null,
    help: violation.help,
    count: violation.nodes.length,
    targets: violation.nodes.map((node) => node.target.map(String).join(' ')),
  }));
}
