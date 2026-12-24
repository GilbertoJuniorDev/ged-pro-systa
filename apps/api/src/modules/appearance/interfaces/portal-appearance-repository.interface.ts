import type { PortalAppearance } from '@ged/database';
import type { UpdateLogoData } from '../logo-slots';

export const PORTAL_APPEARANCE_REPOSITORY = 'PORTAL_APPEARANCE_REPOSITORY';

export interface UpdatePortalAppearanceData {
  readonly primaryColor: string;
  readonly secondaryColor: string;
  readonly backgroundColor: string;
  readonly heroTitle: string;
  readonly heroSubtitle: string;
  readonly footerMessage: string;
  readonly useDefaultTheme: boolean;
}

export interface IPortalAppearanceRepository {
  /** A migration semeia a linha singleton — sempre existe exatamente 1. */
  findSingleton(): Promise<PortalAppearance>;
  update(data: UpdatePortalAppearanceData): Promise<PortalAppearance>;
  updateLogo(data: UpdateLogoData): Promise<PortalAppearance>;
}
