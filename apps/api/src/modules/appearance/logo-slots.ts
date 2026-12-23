import { LOGO_BACKGROUND, type LogoBackground, type LogoPresenceDto } from '@ged/types';
import type { LogoStorageService, SavedLogo } from './logo-storage.service';

/** As colunas de Logo, iguais na Aparência do Sistema e na do Portal. */
export interface LogoColumns {
  readonly logoPath: string | null;
  readonly logoMimeType: string | null;
  readonly logoDarkPath: string | null;
  readonly logoDarkMimeType: string | null;
}

/** Só as colunas informadas mudam. */
export interface UpdateLogoData extends Partial<LogoColumns> {
  readonly logoVersion: number;
}

export interface LogoFile {
  readonly stream: NodeJS.ReadableStream;
  readonly mimeType: string;
}

/** O caminho guardado para um fundo, sem recorrer ao outro. */
export function logoPathOf(setting: LogoColumns, background: LogoBackground): string | null {
  return background === LOGO_BACKGROUND.DARK ? setting.logoDarkPath : setting.logoPath;
}

export function logoColumnsFor(background: LogoBackground, logo: SavedLogo | null): Partial<LogoColumns> {
  const path = logo?.path ?? null;
  const mimeType = logo?.mimeType ?? null;
  return background === LOGO_BACKGROUND.DARK
    ? { logoDarkPath: path, logoDarkMimeType: mimeType }
    : { logoPath: path, logoMimeType: mimeType };
}

export function noLogoColumns(backgrounds: readonly LogoBackground[]): Partial<LogoColumns> {
  return backgrounds.reduce((columns, item) => ({ ...columns, ...logoColumnsFor(item, null) }), {});
}

/** Os caminhos dos fundos pedidos, com o nome da coluna de cada um (Auditoria). */
export function logoPaths(
  setting: LogoColumns,
  backgrounds: readonly LogoBackground[],
): Record<string, string | null> {
  return Object.fromEntries(
    backgrounds.map((item) => [
      item === LOGO_BACKGROUND.DARK ? 'logoDarkPath' : 'logoPath',
      logoPathOf(setting, item),
    ]),
  );
}

export function logoPresence(setting: LogoColumns & { readonly logoVersion: number }): LogoPresenceDto {
  // Com `!= null`, uma linha sem as colunas do fundo escuro conta como sem esse Logo.
  const hasLightLogo = setting.logoPath != null;
  const hasDarkLogo = setting.logoDarkPath != null;
  return {
    hasLogo: hasLightLogo || hasDarkLogo,
    hasLightLogo,
    hasDarkLogo,
    logoVersion: setting.logoVersion,
  };
}

/** O Logo de um fundo; sem ele, ou com o arquivo perdido, o do outro fundo. */
export async function openLogo(
  storage: LogoStorageService,
  setting: LogoColumns,
  background: LogoBackground,
): Promise<LogoFile | null> {
  const light = { path: setting.logoPath, mimeType: setting.logoMimeType };
  const dark = { path: setting.logoDarkPath, mimeType: setting.logoDarkMimeType };
  const candidates = background === LOGO_BACKGROUND.DARK ? [dark, light] : [light, dark];

  for (const { path, mimeType } of candidates) {
    if (path && mimeType && (await storage.exists(path))) {
      return { stream: storage.getReadStream(path), mimeType };
    }
  }
  return null;
}
