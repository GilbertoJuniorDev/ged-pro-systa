import { z } from 'zod';
import { DEFAULT_PALETTE } from '@ged/types';
import { isHexColor, type Palette } from '@ged/utils';
import type { AdminAppearance, AppearanceChanges } from '@/hooks/use-appearance';
import type { LogoScope } from '@/lib/appearance';
import type { PortalAppearanceAdminDto } from '@/types';

export const PALETTE_FIELDS = [
  { name: 'primaryColor', label: 'Cor primária' },
  { name: 'secondaryColor', label: 'Cor secundária' },
  { name: 'backgroundColor', label: 'Cor de fundo' },
] as const;

const requiredText = (max: number) => z.string().trim().min(1, 'Obrigatório').max(max);

/** As duas abas têm os mesmos campos; os textos só existem, e só são exigidos, no Portal. */
export function appearanceSchema(scope: LogoScope) {
  const text = (max: number) => (scope === 'portal' ? requiredText(max) : z.string());
  return z
    .object({
      useDefaultTheme: z.boolean(),
      primaryColor: z.string(),
      secondaryColor: z.string(),
      backgroundColor: z.string(),
      heroTitle: text(200),
      heroSubtitle: text(400),
      footerMessage: text(400),
    })
    .superRefine((values, ctx) => {
      // Com as cores da Systa, as do assinante ficam guardadas e fora da tela.
      if (values.useDefaultTheme) return;
      for (const { name } of PALETTE_FIELDS) {
        if (isHexColor(values[name])) continue;
        ctx.addIssue({ code: 'custom', path: [name], message: 'Cor deve estar no formato #RRGGBB' });
      }
    });
}

export type AppearanceValues = z.infer<ReturnType<typeof appearanceSchema>>;

function isPortal(appearance: AdminAppearance): appearance is PortalAppearanceAdminDto {
  return 'heroTitle' in appearance;
}

export function toFormValues(saved: AdminAppearance): AppearanceValues {
  const texts = isPortal(saved) ? saved : { heroTitle: '', heroSubtitle: '', footerMessage: '' };
  return {
    useDefaultTheme: saved.useDefaultTheme,
    primaryColor: saved.primaryColor,
    secondaryColor: saved.secondaryColor,
    backgroundColor: saved.backgroundColor,
    heroTitle: texts.heroTitle,
    heroSubtitle: texts.heroSubtitle,
    footerMessage: texts.footerMessage,
  };
}

/** A Paleta que vale com o que está no formulário: a da Systa ou a do assinante. */
export function effectivePalette(values: AppearanceValues): Palette {
  const { primaryColor, secondaryColor, backgroundColor } = values.useDefaultTheme
    ? DEFAULT_PALETTE
    : values;
  return { primaryColor, secondaryColor, backgroundColor };
}

/**
 * O que vai para a API. As cores do assinante seguem junto mesmo com as da Systa em uso, para
 * voltarem ao desmarcar; uma que ficou incompleta dá lugar à salva.
 */
export function toSettings(
  scope: LogoScope,
  values: AppearanceValues,
  saved: AdminAppearance,
): NonNullable<AppearanceChanges['settings']> {
  const color = (name: (typeof PALETTE_FIELDS)[number]['name']) =>
    isHexColor(values[name]) ? values[name] : saved[name];
  const colors = {
    primaryColor: color('primaryColor'),
    secondaryColor: color('secondaryColor'),
    backgroundColor: color('backgroundColor'),
    useDefaultTheme: values.useDefaultTheme,
  };
  if (scope === 'system') return colors;
  const { heroTitle, heroSubtitle, footerMessage } = values;
  return { ...colors, heroTitle, heroSubtitle, footerMessage };
}
