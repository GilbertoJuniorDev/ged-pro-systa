import type { PortalAppearanceAdminDto } from '@ged/types';
import type { PortalAppearance } from '@ged/database';
import { logoPresence } from '../logo-slots';

export class PortalAppearanceResponseDto implements PortalAppearanceAdminDto {
  readonly primaryColor!: string;
  readonly secondaryColor!: string;
  readonly backgroundColor!: string;
  readonly useDefaultTheme!: boolean;
  readonly hasLogo!: boolean;
  readonly hasLightLogo!: boolean;
  readonly hasDarkLogo!: boolean;
  readonly logoVersion!: number;
  readonly heroTitle!: string;
  readonly heroSubtitle!: string;
  readonly footerMessage!: string;
  readonly updatedAt!: string;

  constructor(setting: PortalAppearance) {
    this.primaryColor = setting.primaryColor;
    this.secondaryColor = setting.secondaryColor;
    this.backgroundColor = setting.backgroundColor;
    this.useDefaultTheme = setting.useDefaultTheme;
    Object.assign(this, logoPresence(setting));
    this.heroTitle = setting.heroTitle;
    this.heroSubtitle = setting.heroSubtitle;
    this.footerMessage = setting.footerMessage;
    this.updatedAt = setting.updatedAt.toISOString();
  }
}
