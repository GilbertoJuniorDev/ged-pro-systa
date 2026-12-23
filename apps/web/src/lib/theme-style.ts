import {
  deriveSemanticTokens,
  SEMANTIC_TOKEN_NAMES,
  type Palette,
  type SemanticTokenName,
  type SemanticTokens,
  type ThemeMode,
} from '@ged/utils';
import { DEFAULT_PORTAL_APPEARANCE, DEFAULT_SYSTEM_APPEARANCE } from '@ged/types';

/**
 * CSS de tema injetado em runtime a partir da Aparência salva pelo admin: os tokens semânticos
 * `--ged-*` (ADR 0002), derivados de Paleta × Tema.
 *
 * - **Sistema** (`buildSystemThemeCss`): no documento todo, nos dois Temas.
 * - **Portal** (`buildPortalThemeCss`): só no wrapper dele, da Paleta dele e sempre claro.
 *
 * Nenhuma rampa do Tailwind é retingida: a regra de lint `ged/no-raw-color-classes` proíbe
 * rampas cruas nas telas.
 *
 * Duas regras de cascata sustentam isso e NÃO podem ser afrouxadas:
 *
 * 1. **Nunca envolver o CSS gerado em `@layer`.** O tema do Tailwind vive dentro de
 *    `@layer theme`, e em CSS cascade layers qualquer regra SEM layer vence qualquer regra
 *    COM layer, independentemente de ordem e especificidade. É isso que torna irrelevante
 *    a posição em que o React/Next acaba inserindo a `<style>` no documento.
 * 2. **Especificidade reforçada** (`:root:root`, `.dark.dark`): vence regras estáticas
 *    unlayered de `globals.css` sem depender da ordem dos arquivos. A do Portal é tripla: vence
 *    também o `.light.light` do Sistema, que casa com o mesmo wrapper.
 */

/** Classe do wrapper do portal — ver `app/(public)/portal/layout.tsx`. */
export const PORTAL_THEME_CLASS = 'ged-portal';

/**
 * Paleta padrão do sistema. Também é o fallback do caminho de erro (cor corrompida no
 * banco): o CSS vai para `dangerouslySetInnerHTML`, então cair nos defaults é preferível a
 * emitir lixo.
 */
export const DEFAULT_SYSTEM_PALETTE: Palette = {
  primaryColor: DEFAULT_SYSTEM_APPEARANCE.primaryColor,
  secondaryColor: DEFAULT_SYSTEM_APPEARANCE.secondaryColor,
  backgroundColor: DEFAULT_SYSTEM_APPEARANCE.backgroundColor,
};

const DEFAULT_PORTAL_PALETTE: Palette = {
  primaryColor: DEFAULT_PORTAL_APPEARANCE.primaryColor,
  secondaryColor: DEFAULT_PORTAL_APPEARANCE.secondaryColor,
  backgroundColor: DEFAULT_PORTAL_APPEARANCE.backgroundColor,
};

/** CSS do tema do sistema — os tokens semânticos `--ged-*` por Tema. */
export function buildSystemThemeCss(palette: Palette): string {
  try {
    return renderSemanticTokensCss(palette);
  } catch {
    return renderSemanticTokensCss(DEFAULT_SYSTEM_PALETTE);
  }
}

/** Prefixo das custom properties dos tokens semânticos — `--ged-primary`, `--ged-surface`… */
export const SEMANTIC_TOKEN_PREFIX = '--ged-';

/**
 * Custom properties `--ged-*` de um conjunto de tokens — serve de CSS ou de estilo inline
 * (`CSSProperties & SemanticTokenVars` aceita as chaves `--*` sem cast).
 */
export type SemanticTokenVars = Readonly<Record<`--${string}`, string>>;

function tokenProperty(name: SemanticTokenName): `--${string}` {
  return `${SEMANTIC_TOKEN_PREFIX}${name}`;
}

/** `var(--ged-<name>)` — para usar um token em código TS (SVG, estilo inline). */
export function tokenVar(name: SemanticTokenName): string {
  return `var(${tokenProperty(name)})`;
}

/** Os tokens como `{ '--ged-primary': '#…', … }`, na ordem de `SEMANTIC_TOKEN_NAMES`. */
export function semanticTokenVars(tokens: SemanticTokens): SemanticTokenVars {
  return Object.fromEntries(SEMANTIC_TOKEN_NAMES.map((name) => [tokenProperty(name), tokens[name]]));
}

function declareSemanticTokens(palette: Palette, mode: ThemeMode): string {
  const vars = semanticTokenVars(deriveSemanticTokens(palette, mode).tokens);
  return Object.entries(vars)
    .map(([property, value]) => `${property}:${value};`)
    .join('');
}

/**
 * Tokens semânticos (ADR 0002) por Tema, com **Tema por trecho da tela**.
 *
 * Os valores são hex literais (sem `var()`; o vidro é `#RRGGBBAA`) declarados no próprio elemento marcado com
 * `.dark`/`.light`, então cada elemento herda os tokens do ancestral marcado mais próximo —
 * não só do `<html>`. É o que deixa um trecho `.light` claro dentro de um
 * `<html class="dark">`, e vice-versa.
 *
 * Especificidade: `:root:root` (0-2-0) é o padrão claro (antes do next-themes pôr a
 * classe); `:root:root.dark` (0-3-0) vence-o no `<html>`; `.dark.dark`/`.light.light`
 * (0-2-0) marcam trechos. Sem `@layer` (ver regras de cascata no topo do arquivo).
 */
function renderSemanticTokensCss(palette: Palette): string {
  return (
    `:root:root,.light.light{${declareSemanticTokens(palette, 'light')}}` +
    `:root:root.dark,.dark.dark{${declareSemanticTokens(palette, 'dark')}}`
  );
}

/**
 * CSS do tema do Portal: os tokens da Paleta dele, sempre do Tema claro, com escopo no wrapper.
 *
 * O Portal divide o documento e o `:root` com o Sistema (`(public)` é route group, não cria
 * `<html>` próprio). Custom properties herdam, então redeclará-las no wrapper sobrescreve só
 * aquela subárvore, janelas e suspensos incluídos.
 */
export function buildPortalThemeCss(palette: Palette): string {
  try {
    return renderPortalCss(palette);
  } catch {
    return renderPortalCss(DEFAULT_PORTAL_PALETTE);
  }
}

function renderPortalCss(palette: Palette): string {
  return `${`.${PORTAL_THEME_CLASS}`.repeat(3)}{${declareSemanticTokens(palette, 'light')}}`;
}
