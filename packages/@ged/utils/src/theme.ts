import type { DepartmentColor } from '@ged/types';

const HEX_PATTERN = /^#[0-9A-Fa-f]{6}$/;

/** Cor completa no formato #RRGGBB? */
export function isHexColor(value: string): boolean {
  return HEX_PATTERN.test(value);
}

function assertValidHex(hex: string): void {
  if (!isHexColor(hex)) {
    throw new Error(`Cor inválida: "${hex}" (esperado formato #RRGGBB)`);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

interface Hsl {
  readonly h: number;
  readonly s: number;
  readonly l: number;
}

/** Converte #RRGGBB para HSL (h em graus 0-360, s/l em percentual 0-100) */
export function hexToHsl(hex: string): Hsl {
  assertValidHex(hex);

  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
  }
  h = ((h * 60) + 360) % 360;

  const l = (max + min) / 2;
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));

  // Sem arredondar aqui: h/s/l ficam em ponto flutuante para que o roundtrip
  // hexToHsl -> hslToHex preserve a cor original (arredondar cedo perde precisão
  // que se acumula nos 3 canais RGB na conversão de volta).
  return { h, s: s * 100, l: l * 100 };
}

/** Converte HSL (h 0-360, s/l 0-100) para #RRGGBB */
export function hslToHex(h: number, s: number, l: number): string {
  const sat = clamp(s, 0, 100) / 100;
  const lig = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lig - c / 2;

  let [r, g, b] = [0, 0, 0];
  const hh = ((h % 360) + 360) % 360;

  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (channel: number): string => {
    const v = Math.round((channel + m) * 255);
    return clamp(v, 0, 255).toString(16).padStart(2, '0');
  };

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function srgbChannelToLinear(channel: number): number {
  return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

/** Luminância relativa (WCAG 2.x) de uma cor #RRGGBB */
export function relativeLuminance(hex: string): number {
  assertValidHex(hex);
  const r = srgbChannelToLinear(parseInt(hex.slice(1, 3), 16) / 255);
  const g = srgbChannelToLinear(parseInt(hex.slice(3, 5), 16) / 255);
  const b = srgbChannelToLinear(parseInt(hex.slice(5, 7), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste (WCAG 2.x) entre duas cores #RRGGBB — sempre >= 1 */
export function contrastRatio(hexA: string, hexB: string): number {
  const lA = relativeLuminance(hexA);
  const lB = relativeLuminance(hexB);
  const lighter = Math.max(lA, lB);
  const darker = Math.min(lA, lB);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Contraste mínimo do WCAG 2.x (AA) para texto normal. */
export const WCAG_AA_CONTRAST = 4.5;
const FOREGROUND_LIGHT = '#ffffff';
const FOREGROUND_DARK = '#0f172a';

/**
 * Escolhe branco ou um escuro de referência como cor de texto sobre `hex`, priorizando
 * contraste AA (4.5:1). Quando nenhum dos dois atinge AA (cores de luminância
 * intermediária), devolve o de maior contraste — o melhor possível para aquela cor.
 */
export function readableForeground(hex: string): string {
  const contrastWithLight = contrastRatio(hex, FOREGROUND_LIGHT);
  const contrastWithDark = contrastRatio(hex, FOREGROUND_DARK);

  if (contrastWithLight >= WCAG_AA_CONTRAST) return FOREGROUND_LIGHT;
  if (contrastWithDark >= WCAG_AA_CONTRAST) return FOREGROUND_DARK;
  return contrastWithLight >= contrastWithDark ? FOREGROUND_LIGHT : FOREGROUND_DARK;
}

// ─── Rampa neutra ───────────────────────────────────────────────────────────
// Os neutros (fundos, texto e borda) saem de uma rampa com a luminância da `slate` do Tailwind,
// tingida com o matiz da cor de fundo da Paleta.

export const COLOR_SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
export type ColorShade = (typeof COLOR_SHADES)[number];
export type ColorScale = Readonly<Record<ColorShade, string>>;

export const TAILWIND_SLATE_SCALE: ColorScale = {
  50: '#f8fafc',
  100: '#f1f5f9',
  200: '#e2e8f0',
  300: '#cbd5e1',
  400: '#94a3b8',
  500: '#64748b',
  600: '#475569',
  700: '#334155',
  800: '#1e293b',
  900: '#0f172a',
  950: '#020617',
};

/** Precisão da busca binária de luminância — bem abaixo do passo de 1/255 de um canal. */
const LUMINANCE_EPSILON = 1e-4;
const LUMINANCE_SEARCH_STEPS = 24;

function normalizeHue(hue: number): number {
  return ((hue % 360) + 360) % 360;
}

/**
 * Acha o L (0-100) cuja cor `hsl(hue, saturation, L)` tem a luminância relativa alvo.
 * A luminância cresce monotonicamente com L para h/s fixos, então a busca binária é
 * válida. Devolve o candidato original quando ele já casa — o que mantém a identidade
 * exata com a referência quando nada precisa ser corrigido.
 */
function solveLightnessForLuminance(
  hue: number,
  saturation: number,
  seedLightness: number,
  targetLuminance: number,
): string {
  const seed = hslToHex(hue, saturation, seedLightness);
  if (Math.abs(relativeLuminance(seed) - targetLuminance) <= LUMINANCE_EPSILON) return seed;

  let low = 0;
  let high = 100;
  let best = seed;

  for (let i = 0; i < LUMINANCE_SEARCH_STEPS; i += 1) {
    const mid = (low + high) / 2;
    best = hslToHex(hue, saturation, mid);
    const luminance = relativeLuminance(best);

    if (Math.abs(luminance - targetLuminance) <= LUMINANCE_EPSILON) return best;
    if (luminance < targetLuminance) low = mid;
    else high = mid;
  }

  return best;
}

/** Constrói o Record completo sem `as` — cada parada é escrita explicitamente. */
function buildScale(resolve: (shade: ColorShade) => string): ColorScale {
  return {
    50: resolve(50),
    100: resolve(100),
    200: resolve(200),
    300: resolve(300),
    400: resolve(400),
    500: resolve(500),
    600: resolve(600),
    700: resolve(700),
    800: resolve(800),
    900: resolve(900),
    950: resolve(950),
  };
}

/** Parada da `slate` em que a cor de fundo da Paleta é ancorada. */
const NEUTRAL_ANCHOR_SHADE = 900;

/**
 * Rampa neutra tingida pela cor de fundo da Paleta. Ela carrega texto, borda E superfície ao
 * mesmo tempo, então a escada de luminância *é* o sistema de contraste do app: mexer nela
 * moveria todos os pares texto/fundo de uma vez. Por isso só matiz e saturação mudam:
 * - o matiz acompanha a variação da `slate` ao longo da rampa;
 * - a saturação é proporcional, com teto na da `slate` (nunca mais colorida que ela);
 * - o L é corrigido para manter a luminância WCAG da `slate`, que girar o matiz alteraria.
 */
export function deriveNeutralScale(backgroundColor: string): ColorScale {
  const picked = hexToHsl(backgroundColor);
  const anchor = hexToHsl(TAILWIND_SLATE_SCALE[NEUTRAL_ANCHOR_SHADE]);
  const saturationRatio = Math.min(picked.s / anchor.s, 1);

  return buildScale((shade) => {
    const reference = TAILWIND_SLATE_SCALE[shade];
    const { h, s, l } = hexToHsl(reference);
    return solveLightnessForLuminance(
      normalizeHue(picked.h + (h - anchor.h)),
      clamp(s * saturationRatio, 0, 100),
      l,
      relativeLuminance(reference),
    );
  });
}

// ─── Tokens semânticos (ADR 0002) ───────────────────────────────────────────
// A interface é colorida por tokens semânticos calculados a partir da Paleta (cores do
// admin) combinada com o Tema (escolha claro/escuro de cada usuário). Regras:
// - a cor de fundo da Paleta define só o MATIZ dos neutros; a luminosidade é fixa por Tema;
// - a primária é ajustada por Tema quando não atinge 4.5:1 contra os fundos, e a derivação
//   informa o ajuste (`primaryAdjusted`) para o formulário de Aparência poder avisar;
// - status (`success`/`warning`/`danger`/`info`) são fixos, independentes da Paleta;
// - degradê, vidro e barra lateral saem da mesma Paleta (ADR 0004).

export const THEME_MODES = ['light', 'dark'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

/** As cores escolhidas pelo admin (ver GLOSSARY: Paleta). */
export interface Palette {
  readonly primaryColor: string;
  readonly secondaryColor: string;
  readonly backgroundColor: string;
}

export const SEMANTIC_TOKEN_NAMES = [
  'background',
  'surface',
  'surface-elevated',
  'foreground',
  'muted-foreground',
  'border',
  'ring',
  'primary',
  'primary-hover',
  'primary-soft',
  'primary-foreground',
  'secondary',
  'success',
  'warning',
  'danger',
  'info',
  'canvas-from',
  'canvas-to',
  'glass',
  'brand-from',
  'brand-to',
  'brand-foreground',
  'brand-vivid-from',
  'brand-vivid-to',
  'sidebar',
  'sidebar-accent',
  'sidebar-border',
  'sidebar-foreground',
  'sidebar-muted-foreground',
  'sidebar-highlight',
  'department-violeta',
  'department-azul',
  'department-ciano',
  'department-verde',
  'department-oliva',
  'department-ambar',
  'department-vermelho',
  'department-magenta',
  'department-foreground',
] as const;
export type SemanticTokenName = (typeof SEMANTIC_TOKEN_NAMES)[number];
export type SemanticTokens = Readonly<Record<SemanticTokenName, string>>;

/**
 * Tamanho do ajuste que a derivação fez na primária num Tema:
 * - `none`: a cor escolhida já atingia 4.5:1 e foi usada intacta;
 * - `minor`: ajustada, mas o tom final ainda é reconhecível como a cor escolhida;
 * - `large`: o tom final é visivelmente outra cor (ver `LARGE_PRIMARY_ADJUSTMENT_CONTRAST`).
 */
export type PrimaryAdjustment = 'none' | 'minor' | 'large';

/**
 * Contraste entre a primária escolhida e a final a partir do qual o ajuste é "grande".
 * 3:1 é o mínimo do WCAG 1.4.11 para duas cores serem distinguíveis entre si — acima dele
 * o admin veria, no app, uma cor claramente diferente da que escolheu.
 */
export const LARGE_PRIMARY_ADJUSTMENT_CONTRAST = 3;

/** Classifica a distância entre a primária escolhida e a que a derivação aplicou. */
export function classifyPrimaryAdjustment(chosen: string, applied: string): PrimaryAdjustment {
  if (chosen.toLowerCase() === applied.toLowerCase()) return 'none';
  return contrastRatio(chosen, applied) >= LARGE_PRIMARY_ADJUSTMENT_CONTRAST ? 'large' : 'minor';
}

export interface DerivedTheme {
  readonly tokens: SemanticTokens;
  /** true quando a primária da Paleta não atingia 4.5:1 neste Tema e foi ajustada. */
  readonly primaryAdjusted: boolean;
  /** Tamanho do ajuste da primária neste Tema — ver `classifyPrimaryAdjustment`. */
  readonly primaryAdjustment: PrimaryAdjustment;
}

type NeutralRole = 'background' | 'surface' | 'surface-elevated' | 'foreground' | 'muted-foreground' | 'border';
type StatusRole = 'success' | 'warning' | 'danger' | 'info';

/**
 * Paradas da rampa neutra (luminância casada com a do slate, ver `deriveNeutralScale`) para
 * cada papel. `null` = branco puro — no claro, cartões e popovers são brancos.
 */
const NEUTRAL_SHADES: Readonly<Record<ThemeMode, Readonly<Record<NeutralRole, ColorShade | null>>>> = {
  dark: {
    background: 950,
    surface: 900,
    'surface-elevated': 800,
    foreground: 50,
    'muted-foreground': 400,
    border: 700,
  },
  light: {
    background: 50,
    surface: null,
    'surface-elevated': null,
    foreground: 900,
    'muted-foreground': 600,
    border: 200,
  },
};

/**
 * Status fixos (Tailwind green/amber/red/sky): -400 no escuro; no claro, -800 (-700 no
 * vermelho), o primeiro tom que atinge 4.5:1 também sobre o vidro (ver `GLASS_ALPHA`).
 */
const STATUS_COLORS: Readonly<Record<ThemeMode, Readonly<Record<StatusRole, string>>>> = {
  dark: { success: '#4ade80', warning: '#fbbf24', danger: '#f87171', info: '#38bdf8' },
  light: { success: '#166534', warning: '#92400e', danger: '#b91c1c', info: '#075985' },
};

/**
 * Cores de destaque dos departamentos: fixas, como os status, porque identificam e não seguem a
 * Paleta. São fundo de ícone (tons -700 no claro e perto de -400 no escuro), com `department-foreground`
 * por cima a 4.5:1; contra a tela em volta, atingem 3:1.
 */
const DEPARTMENT_COLOR_TOKENS: Readonly<
  Record<ThemeMode, Readonly<Record<`department-${DepartmentColor}`, string>>>
> = {
  dark: {
    'department-violeta': '#c084fc',
    'department-azul': '#60a5fa',
    'department-ciano': '#22d3ee',
    'department-verde': '#4ade80',
    'department-oliva': '#a3e635',
    'department-ambar': '#fbbf24',
    'department-vermelho': '#fa7f7f',
    'department-magenta': '#f472b6',
  },
  light: {
    'department-violeta': '#7e22ce',
    'department-azul': '#1d4ed8',
    'department-ciano': '#0e7490',
    'department-verde': '#15803d',
    'department-oliva': '#4d7c0f',
    'department-ambar': '#b45309',
    'department-vermelho': '#b91c1c',
    'department-magenta': '#be185d',
  },
};

const WHITE = '#ffffff';
const BLACK = '#000000';
const LIGHTNESS_SEARCH_STEPS = 32;
const HOVER_LIGHTNESS_STEP = 8;
const SOFT_LIGHTNESS: Readonly<Record<ThemeMode, number>> = { light: 96, dark: 20 };
const SOFT_SATURATION_RATIO: Readonly<Record<ThemeMode, number>> = { light: 1, dark: 0.6 };

// ─── Degradê, vidro e barra lateral (ADR 0004) ──────────────────────────────

/**
 * Opacidade do vidro (a superfície do Tema). É o mínimo, com folga, para todo token de texto
 * atingir 4.5:1 sobre QUALQUER fundo: preto no Tema claro e branco no escuro são os piores
 * casos. Por isso não depende da Paleta nem do que rola por trás.
 */
const GLASS_ALPHA: Readonly<Record<ThemeMode, number>> = { light: 0.86, dark: 0.88 };

/**
 * Quanto as cores da Paleta tingem as pontas do fundo da página. Menor que a transparência do
 * vidro, então o fundo nunca é pior para o texto do que o vidro.
 */
const CANVAS_TINT: Readonly<Record<ThemeMode, number>> = { light: 0.1, dark: 0.12 };

/** Luminância fixa da barra lateral: escura nos dois Temas, com qualquer Paleta. */
const SIDEBAR_LUMINANCE = { sidebar: 0.012, accent: 0.04, border: 0.05 } as const;
const SIDEBAR_MAX_SATURATION = 65;

/** Mistura linear em sRGB: o que o navegador pinta com `top` a `alpha` sobre `bottom`. */
function mixColors(top: string, bottom: string, alpha: number): string {
  const channel = (start: number): string => {
    const a = parseInt(top.slice(start, start + 2), 16);
    const b = parseInt(bottom.slice(start, start + 2), 16);
    return Math.round(a * alpha + b * (1 - alpha)).toString(16).padStart(2, '0');
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

function withAlpha(hex: string, alpha: number): string {
  return `${hex}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;
}

type SidebarTokenName = Extract<SemanticTokenName, `sidebar${string}`>;
type BrandTokenName = Extract<SemanticTokenName, `brand-${string}`>;

/**
 * Degradê da primária para a secundária. `brand-from`/`brand-to` levam texto: cada ponta é
 * escurecida até 4.5:1 com branco, e como a luminância ao longo da mistura sRGB é convexa, o
 * pior ponto é sempre uma ponta. `brand-vivid-*` são as cores puras, só para áreas sem texto.
 */
function deriveBrandTokens(palette: Palette): Readonly<Record<BrandTokenName, string>> {
  return {
    'brand-from': ensureContrast(palette.primaryColor, [WHITE], 'light').color,
    'brand-to': ensureContrast(palette.secondaryColor, [WHITE], 'light').color,
    'brand-foreground': WHITE,
    'brand-vivid-from': palette.primaryColor,
    'brand-vivid-to': palette.secondaryColor,
  };
}

/** Barra lateral no matiz da primária; não recebe o Tema porque é igual nos dois. */
function deriveSidebarTokens(
  palette: Palette,
  neutral: ColorScale,
): Readonly<Record<SidebarTokenName, string>> {
  const { h, s, l } = hexToHsl(palette.primaryColor);
  const saturation = Math.min(s, SIDEBAR_MAX_SATURATION);
  const shade = (luminance: number): string =>
    solveLightnessForLuminance(h, saturation, l, luminance);
  const sidebar = shade(SIDEBAR_LUMINANCE.sidebar);
  const accent = shade(SIDEBAR_LUMINANCE.accent);

  return {
    sidebar,
    'sidebar-accent': accent,
    'sidebar-border': shade(SIDEBAR_LUMINANCE.border),
    'sidebar-foreground': neutral[50],
    'sidebar-muted-foreground': neutral[300],
    'sidebar-highlight': ensureContrast(palette.secondaryColor, [sidebar, accent], 'dark').color,
  };
}

/** true quando `hex` atinge 4.5:1 (AA) contra todos os `canvases`. */
export function meetsContrast(hex: string, canvases: readonly string[]): boolean {
  return canvases.every((canvas) => contrastRatio(hex, canvas) >= WCAG_AA_CONTRAST);
}

/**
 * Devolve `hex` intacta se já atinge 4.5:1 contra todos os `canvases`; senão, move só a
 * luminosidade (HSL) — para cima no escuro, para baixo no claro — até o primeiro valor que
 * atinge. Luminância cresce monotonicamente com L (h/s fixos), então a busca binária vale;
 * as pontas (branco/preto) sempre atingem 4.5:1 contra os fundos fixos dos Temas.
 */
function ensureContrast(
  hex: string,
  canvases: readonly string[],
  mode: ThemeMode,
): { readonly color: string; readonly adjusted: boolean } {
  if (meetsContrast(hex, canvases)) return { color: hex, adjusted: false };

  const { h, s, l } = hexToHsl(hex);
  // `passing` é sempre um L que atinge o contraste; `failing`, um que não atinge.
  let failing = l;
  let passing = mode === 'dark' ? 100 : 0;

  for (let i = 0; i < LIGHTNESS_SEARCH_STEPS; i += 1) {
    const mid = (failing + passing) / 2;
    if (meetsContrast(hslToHex(h, s, mid), canvases)) passing = mid;
    else failing = mid;
  }

  return { color: hslToHex(h, s, passing), adjusted: true };
}

function hoverOf(hex: string, mode: ThemeMode): string {
  const { h, s, l } = hexToHsl(hex);
  const towardContrast = mode === 'dark' ? l + HOVER_LIGHTNESS_STEP : l - HOVER_LIGHTNESS_STEP;
  // Sem espaço na direção do contraste (primária já branca/preta): vai no sentido oposto.
  const lightness =
    towardContrast > 100 || towardContrast < 0
      ? mode === 'dark'
        ? l - HOVER_LIGHTNESS_STEP
        : l + HOVER_LIGHTNESS_STEP
      : towardContrast;
  return hslToHex(h, s, lightness);
}

function softOf(hex: string, mode: ThemeMode): string {
  const { h, s } = hexToHsl(hex);
  return hslToHex(h, s * SOFT_SATURATION_RATIO[mode], SOFT_LIGHTNESS[mode]);
}

/**
 * Deriva os tokens semânticos de uma Paleta para um Tema. Lança erro se alguma cor da
 * Paleta não for `#RRGGBB` — quem emite CSS deve cair na Paleta padrão nesse caso.
 */
export function deriveSemanticTokens(palette: Palette, mode: ThemeMode): DerivedTheme {
  const neutral = deriveNeutralScale(palette.backgroundColor);
  const shades = NEUTRAL_SHADES[mode];
  const neutralOf = (role: NeutralRole): string => {
    const shade = shades[role];
    return shade === null ? WHITE : neutral[shade];
  };

  const background = neutralOf('background');
  const surface = neutralOf('surface');
  const surfaceElevated = neutralOf('surface-elevated');
  const canvasFrom = mixColors(palette.primaryColor, background, CANVAS_TINT[mode]);
  const canvasTo = mixColors(palette.secondaryColor, background, CANVAS_TINT[mode]);
  const worstBehindGlass = mode === 'dark' ? WHITE : BLACK;
  const worstGlass = mixColors(surface, worstBehindGlass, GLASS_ALPHA[mode]);
  const canvases = [background, surface, surfaceElevated, canvasFrom, canvasTo, worstGlass];

  const primary = ensureContrast(palette.primaryColor, canvases, mode);
  const secondary = ensureContrast(palette.secondaryColor, canvases, mode);

  return {
    primaryAdjusted: primary.adjusted,
    primaryAdjustment: primary.adjusted
      ? classifyPrimaryAdjustment(palette.primaryColor, primary.color)
      : 'none',
    tokens: {
      background,
      surface,
      'surface-elevated': surfaceElevated,
      foreground: neutralOf('foreground'),
      'muted-foreground': neutralOf('muted-foreground'),
      border: neutralOf('border'),
      ring: primary.color,
      primary: primary.color,
      'primary-hover': hoverOf(primary.color, mode),
      'primary-soft': softOf(primary.color, mode),
      'primary-foreground': readableForeground(primary.color),
      secondary: secondary.color,
      ...STATUS_COLORS[mode],
      'canvas-from': canvasFrom,
      'canvas-to': canvasTo,
      glass: withAlpha(surface, GLASS_ALPHA[mode]),
      ...deriveBrandTokens(palette),
      ...deriveSidebarTokens(palette, neutral),
      ...DEPARTMENT_COLOR_TOKENS[mode],
      'department-foreground': mode === 'dark' ? neutral[950] : WHITE,
    },
  };
}
