import { DEPARTMENT_COLORS } from '@ged/types';
import {
  contrastRatio,
  deriveSemanticTokens,
  hexToHsl,
  relativeLuminance,
  THEME_MODES,
  type Palette,
  type SemanticTokenName,
  type SemanticTokens,
} from './theme';

// ADR 0004: degradê, vidro e barra lateral derivados da Paleta, com texto a 4,5:1.

const SYSTA: Palette = {
  primaryColor: '#5B1FA6',
  secondaryColor: '#E6339F',
  backgroundColor: '#F6F1FD',
};

const PALETTES: readonly (readonly [string, Palette])[] = [
  ['padrão Systa', SYSTA],
  ['padrão antiga', { primaryColor: '#4f46e5', secondaryColor: '#0ea5e9', backgroundColor: '#0f172a' }],
  ['tudo branco', { primaryColor: '#ffffff', secondaryColor: '#ffffff', backgroundColor: '#ffffff' }],
  ['tudo preto', { primaryColor: '#000000', secondaryColor: '#000000', backgroundColor: '#000000' }],
  ['preto e branco', { primaryColor: '#000000', secondaryColor: '#ffffff', backgroundColor: '#808080' }],
  ['amarelo e ciano', { primaryColor: '#ffff00', secondaryColor: '#00ffff', backgroundColor: '#00ff00' }],
  ['vermelho e azul puros', { primaryColor: '#ff0000', secondaryColor: '#0000ff', backgroundColor: '#ff0000' }],
  ['cinza médio', { primaryColor: '#777777', secondaryColor: '#808080', backgroundColor: '#777777' }],
];

const CASES = THEME_MODES.flatMap((mode) =>
  PALETTES.map(([label, palette]) => [mode, label, palette] as const),
);

type Rgb = readonly [number, number, number];

function toRgb(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
}

function toHex(rgb: readonly number[]): string {
  return `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
}

/** Pontos do `linear-gradient` CSS entre duas cores (interpolação sRGB, o padrão do CSS). */
function gradientPoints(from: string, to: string): string[] {
  const a = toRgb(from);
  const b = toRgb(to);
  return Array.from({ length: 101 }, (_, i) => toHex(a.map((c, k) => c + ((b[k] ?? 0) - c) * (i / 100))));
}

/** Cor que o navegador pinta com uma camada `#RRGGBBAA` sobre um fundo opaco. */
function over(layer: string, backdrop: string): string {
  const alpha = parseInt(layer.slice(7, 9), 16) / 255;
  const below = toRgb(backdrop);
  return toHex(toRgb(layer).map((c, k) => c * alpha + (below[k] ?? 0) * (1 - alpha)));
}

function worst(text: string, backgrounds: readonly string[]): number {
  return Math.min(...backgrounds.map((background) => contrastRatio(text, background)));
}

/** Todo token usado como cor de texto sobre página, cartão ou vidro. */
const TEXT_TOKENS: readonly SemanticTokenName[] = [
  'foreground',
  'muted-foreground',
  'primary',
  'secondary',
  'success',
  'warning',
  'danger',
  'info',
];

function expectAllTextReadable(tokens: SemanticTokens, backgrounds: readonly string[]): void {
  for (const name of TEXT_TOKENS) {
    expect({ name, ok: worst(tokens[name], backgrounds) >= 4.5 }).toEqual({ name, ok: true });
  }
}

describe('item selecionado', () => {
  it.each(CASES)('Tema %s, %s: a primária atinge 4,5:1 sobre o fundo suave', (mode, _label, palette) => {
    const { tokens } = deriveSemanticTokens(palette, mode);

    expect(worst(tokens.primary, [tokens['primary-soft']])).toBeGreaterThanOrEqual(4.5);
  });

  it('com a Paleta da Systa, o fundo suave se destaca do cartão no Tema escuro', () => {
    const { tokens } = deriveSemanticTokens(SYSTA, 'dark');

    expect(contrastRatio(tokens['primary-soft'], tokens.surface)).toBeGreaterThan(1.1);
  });
});

describe('degradê da marca', () => {
  it.each(CASES)('Tema %s, %s: o texto atinge 4,5:1 em todo o degradê', (mode, _label, palette) => {
    const { tokens } = deriveSemanticTokens(palette, mode);

    const points = gradientPoints(tokens['brand-from'], tokens['brand-to']);
    expect(worst(tokens['brand-foreground'], points)).toBeGreaterThanOrEqual(4.5);
  });

  it('mantém a primária da Systa intacta e escurece só a ponta magenta', () => {
    const { tokens } = deriveSemanticTokens(SYSTA, 'light');

    expect(tokens['brand-from'].toLowerCase()).toBe('#5b1fa6');
    expect(relativeLuminance(tokens['brand-to'])).toBeLessThan(relativeLuminance('#E6339F'));
    expect(Math.abs(hexToHsl(tokens['brand-to']).h - hexToHsl('#E6339F').h)).toBeLessThan(2);
  });

  it('o degradê vivo, sem texto, usa as cores puras da Paleta', () => {
    const { tokens } = deriveSemanticTokens(SYSTA, 'dark');

    expect(tokens['brand-vivid-from']).toBe('#5B1FA6');
    expect(tokens['brand-vivid-to']).toBe('#E6339F');
  });
});

describe('fundo da página em degradê', () => {
  it.each(CASES)('Tema %s, %s: todo texto atinge 4,5:1 em qualquer ponto', (mode, _label, palette) => {
    const { tokens } = deriveSemanticTokens(palette, mode);

    expectAllTextReadable(tokens, [
      ...gradientPoints(tokens['canvas-from'], tokens.background),
      ...gradientPoints(tokens.background, tokens['canvas-to']),
    ]);
  });
});

describe('vidro', () => {
  // Preto e branco são os extremos de luminância: passando sobre eles, o vidro passa sobre
  // qualquer conteúdo que role ou apareça por trás, com ou sem desfoque.
  it.each(CASES)('Tema %s, %s: todo texto atinge 4,5:1 sobre qualquer fundo', (mode, _label, palette) => {
    const { tokens } = deriveSemanticTokens(palette, mode);
    const backdrops = [
      '#000000',
      '#ffffff',
      tokens.foreground,
      tokens.primary,
      ...gradientPoints(tokens['brand-vivid-from'], tokens['brand-vivid-to']),
    ];

    expect(tokens.glass).toMatch(/^#[0-9a-f]{8}$/);
    expectAllTextReadable(tokens, backdrops.map((backdrop) => over(tokens.glass, backdrop)));
  });

  it.each(THEME_MODES)('Tema %s: deixa passar algo do fundo', (mode) => {
    const { tokens } = deriveSemanticTokens(SYSTA, mode);

    expect(parseInt(tokens.glass.slice(7), 16)).toBeLessThan(240);
  });
});

describe('barras dos gráficos', () => {
  // `BarList`, no Dashboard: a barra sobre o trilho `foreground/10`, dentro de um cartão de vidro.
  it.each(CASES)('Tema %s, %s: a barra atinge 3:1 sobre o trilho', (mode, _label, palette) => {
    const { tokens } = deriveSemanticTokens(palette, mode);
    const trilhos = [tokens['canvas-from'], tokens.background, tokens['canvas-to']].map((atras) =>
      over(`${tokens.foreground}1a`, over(tokens.glass, atras)),
    );

    expect(worst(tokens.primary, trilhos)).toBeGreaterThanOrEqual(3);
    expect(worst(tokens['muted-foreground'], trilhos)).toBeGreaterThanOrEqual(3);
  });
});

describe('barra lateral', () => {
  const surfaces = (tokens: SemanticTokens) => [tokens.sidebar, tokens['sidebar-accent']];

  it.each(CASES)('Tema %s, %s: textos e foco atingem 4,5:1 no fundo e no item ativo', (mode, _label, palette) => {
    const { tokens } = deriveSemanticTokens(palette, mode);

    for (const name of ['sidebar-foreground', 'sidebar-muted-foreground', 'sidebar-highlight'] as const) {
      expect(worst(tokens[name], surfaces(tokens))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(PALETTES)('%s: é escura e igual nos dois Temas', (_label, palette) => {
    const pick = (tokens: SemanticTokens) =>
      Object.entries(tokens).filter(([name]) => name.startsWith('sidebar'));
    const light = deriveSemanticTokens(palette, 'light').tokens;

    expect(relativeLuminance(light.sidebar)).toBeLessThan(0.03);
    expect(pick(light)).toEqual(pick(deriveSemanticTokens(palette, 'dark').tokens));
  });

  it('com a Paleta da Systa é violeta-escura', () => {
    const { h, s } = hexToHsl(deriveSemanticTokens(SYSTA, 'light').tokens.sidebar);

    expect(h).toBeGreaterThan(255);
    expect(h).toBeLessThan(280);
    expect(s).toBeGreaterThan(30);
  });
});

describe('cores de departamento', () => {
  it.each(CASES)('Tema %s, %s: o ícone atinge 4,5:1 sobre cada cor, e a cor 3:1 sobre a tela', (mode, _label, palette) => {
    const { tokens } = deriveSemanticTokens(palette, mode);
    const telas = [
      tokens.background,
      tokens.surface,
      tokens['surface-elevated'],
      tokens['canvas-from'],
      tokens['canvas-to'],
      tokens['primary-soft'],
      ...['#000000', '#ffffff'].map((atras) => over(tokens.glass, atras)),
    ];

    for (const cor of DEPARTMENT_COLORS) {
      const fundo = tokens[`department-${cor}`];
      expect({ cor, ok: contrastRatio(tokens['department-foreground'], fundo) >= 4.5 }).toEqual({ cor, ok: true });
      expect({ cor, ok: worst(fundo, telas) >= 3 }).toEqual({ cor, ok: true });
    }
  });

  it.each(THEME_MODES)('Tema %s: são distintas entre si e não dependem da Paleta', (mode) => {
    const cores = (palette: Palette) =>
      DEPARTMENT_COLORS.map((cor) => deriveSemanticTokens(palette, mode).tokens[`department-${cor}`]);

    expect(new Set(cores(SYSTA)).size).toBe(DEPARTMENT_COLORS.length);
    for (const [, palette] of PALETTES) expect(cores(palette)).toEqual(cores(SYSTA));
  });
});
