import type { SystemAppearanceAdminDto } from '@ged/types';
import type { AppearanceSetting } from '@ged/database';
import { logoPresence } from '../logo-slots';

export class SystemAppearanceResponseDto implements SystemAppearanceAdminDto {
  readonly primaryColor!: string;
  readonly secondaryColor!: string;
  readonly backgroundColor!: string;
  readonly useDefaultTheme!: boolean;
  readonly hasLogo!: boolean;
  readonly hasLightLogo!: boolean;
  readonly hasDarkLogo!: boolean;
  readonly logoVersion!: number;
  readonly updatedAt!: string;

  constructor(setting: AppearanceSetting) {
    this.primaryColor = setting.primaryColor;
    this.secondaryColor = setting.secondaryColor;
    this.backgroundColor = setting.backgroundColor;
    this.useDefaultTheme = setting.useDefaultTheme;
    Object.assign(this, logoPresence(setting));
    this.updatedAt = setting.updatedAt.toISOString();
  }
}
