'use client';

import type { CSSProperties } from 'react';
import {
  deriveSemanticTokens,
  THEME_MODES,
  type DerivedTheme,
  type Palette,
  type ThemeMode,
} from '@ged/utils';
import { semanticTokenVars, type SemanticTokenVars } from '@/lib/theme-style';
import type { LogoBackground } from '@/types';
import { BrandMark } from './brand-mark';
import { themeModeTitle } from './theme-mode-label';

interface PaletteThemePreviewProps {
  /** Paleta em edição — o preview acompanha cada mudança do formulário. */
  readonly palette: Palette;
  /** Nome do assinante. */
  readonly name: string;
  /** Logo que vale em cada fundo; `null` mostra a marca padrão. */
  readonly logos: PreviewLogos;
  /** A Aparência do Sistema tem barra lateral, escura nos dois Temas. */
  readonly withSidebar: boolean;
}

export type PreviewLogos = Readonly<Record<LogoBackground, string | null>>;

const STATUS_SAMPLES = [
  { label: 'Sucesso', className: 'ring-success/40 text-success' },
  { label: 'Atenção', className: 'ring-warning/40 text-warning' },
  { label: 'Erro', className: 'ring-danger/40 text-danger' },
  { label: 'Info', className: 'ring-info/40 text-info' },
] as const;

type DerivedThemes = Readonly<Record<ThemeMode, DerivedTheme>>;

/** `null` quando alguma cor ainda não é `#RRGGBB` (o admin está digitando). */
function deriveBothThemes(palette: Palette): DerivedThemes | null {
  try {
    return {
      light: deriveSemanticTokens(palette, 'light'),
      dark: deriveSemanticTokens(palette, 'dark'),
    };
  } catch {
    return null;
  }
}

interface ThemePanelProps extends Omit<PaletteThemePreviewProps, 'palette'> {
  readonly mode: ThemeMode;
  readonly themes: DerivedThemes;
}

/** Logo e nome do assinante, como o fundo pede. */
function Brand({ name, logo }: { readonly name: string; readonly logo: string | null }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- pode ser blob:, que next/image não carrega
        <img src={logo} alt="" className="h-8 w-auto max-w-40 object-contain" />
      ) : (
        <BrandMark kind="mark" />
      )}
      <p className="max-w-full min-w-0 truncate font-heading text-sm font-semibold" title={name}>
        {name}
      </p>
    </div>
  );
}

/**
 * Os tokens derivados viram `--ged-*` inline no painel. Estilo inline vence a regra global
 * `.light.light`/`.dark.dark` (theme-style.ts), então o painel mostra a Paleta EM EDIÇÃO,
 * não a salva — e as classes semânticas de dentro resolvem contra esses valores.
 */
function ThemePanel({ mode, themes, name, logos, withSidebar }: ThemePanelProps) {
  const title = themeModeTitle(mode);
  const style: CSSProperties & SemanticTokenVars = semanticTokenVars(themes[mode].tokens);
  // `.dark` dentro do painel traria de volta os tokens da Paleta salva.
  const sidebarStyle: CSSProperties & SemanticTokenVars = semanticTokenVars(themes.dark.tokens);

  return (
    <div
      role="group"
      aria-label={title}
      className={`${mode} rounded-xl border border-border bg-background p-3 text-foreground`}
      style={style}
    >
      <p className="mb-2 text-xs font-semibold text-muted-foreground">{title}</p>
      {withSidebar && (
        <div
          className="dark mb-2 rounded-lg border border-sidebar-border bg-sidebar p-3 text-sidebar-foreground"
          style={sidebarStyle}
        >
          <Brand name={name} logo={logos.dark} />
          <p className="mt-2 text-xs text-sidebar-muted-foreground">Barra lateral</p>
        </div>
      )}
      <div className="space-y-3 rounded-lg border border-border bg-surface p-3">
        <div className="space-y-1">
          <Brand name={name} logo={logos[mode]} />
          <p className="text-xs text-muted-foreground">Texto de apoio</p>
        </div>
        <button
          type="button"
          tabIndex={-1}
          className="w-full rounded-pill bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
        >
          Botão primário
        </button>
        <div className="flex flex-wrap gap-1.5">
          <span className="rounded-md bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">
            Selecionado
          </span>
          <span className="rounded-md px-2 py-0.5 text-xs font-medium text-secondary ring-1 ring-inset ring-secondary/40">
            Secundária
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUS_SAMPLES.map((sample) => (
            <span
              key={sample.label}
              className={`rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${sample.className}`}
            >
              {sample.label}
            </span>
          ))}
        </div>
        <div className="rounded-lg border border-border bg-surface-elevated px-3 py-2 text-xs text-foreground shadow-sm">
          Menu suspenso
        </div>
      </div>
    </div>
  );
}

/**
 * Pré-visualização da Aparência em edição nos dois Temas, com o nome e o Logo do assinante. Usa a
 * mesma derivação que o app aplica (`deriveSemanticTokens`).
 */
export function PaletteThemePreview({ palette, ...brand }: PaletteThemePreviewProps) {
  const themes = deriveBothThemes(palette);

  if (!themes) {
    return (
      <p className="text-sm text-muted-foreground">
        Informe cores válidas para ver a pré-visualização.
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
      {THEME_MODES.map((mode) => (
        <ThemePanel key={mode} mode={mode} themes={themes} {...brand} />
      ))}
    </div>
  );
}
