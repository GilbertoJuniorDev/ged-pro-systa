import type { AppearanceSetting } from '@ged/database';
import type { UpdateLogoData } from '../logo-slots';

export const SYSTEM_APPEARANCE_REPOSITORY = 'SYSTEM_APPEARANCE_REPOSITORY';

export interface UpdateSystemAppearanceColorsData {
  readonly primaryColor: string;
  readonly secondaryColor: string;
  readonly backgroundColor: string;
  readonly useDefaultTheme: boolean;
}

export interface ISystemAppearanceRepository {
  /** A migration semeia a linha singleton — sempre existe exatamente 1. */
  findSingleton(): Promise<AppearanceSetting>;
  updateColors(data: UpdateSystemAppearanceColorsData): Promise<AppearanceSetting>;
  updateLogo(data: UpdateLogoData): Promise<AppearanceSetting>;
}
