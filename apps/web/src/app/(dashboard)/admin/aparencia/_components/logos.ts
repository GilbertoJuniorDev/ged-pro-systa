import type { AdminAppearance } from '@/hooks/use-appearance';
import type { LogoDraft } from '@/hooks/use-logo-changes';
import { buildLogoUrl, type LogoScope } from '@/lib/appearance';
import type { LogoBackground } from '@/types';

export const BACKGROUNDS = ['light', 'dark'] as const satisfies readonly LogoBackground[];

export const LOGO_LABEL: Readonly<Record<LogoBackground, string>> = {
  light: 'Logo para fundo claro',
  dark: 'Logo para fundo escuro',
};

type LogoUrls = Readonly<Record<LogoBackground, string | null>>;

export interface LogosInForm {
  /** O Logo próprio de cada fundo, contando o que ainda não foi salvo. */
  readonly own: LogoUrls;
  /** O que cada fundo mostra: com um só Logo, ele vale para os dois. */
  readonly shown: LogoUrls;
}

export function logosInForm(scope: LogoScope, saved: AdminAppearance, draft: LogoDraft): LogosInForm {
  const has: Readonly<Record<LogoBackground, boolean>> = { light: saved.hasLightLogo, dark: saved.hasDarkLogo };
  const ownOf = (background: LogoBackground): string | null => {
    if (draft.changes[background] !== undefined) return draft.previews[background] ?? null;
    return has[background] ? buildLogoUrl(scope, saved.logoVersion, background) : null;
  };
  const own = { light: ownOf('light'), dark: ownOf('dark') };
  return { own, shown: { light: own.light ?? own.dark, dark: own.dark ?? own.light } };
}
