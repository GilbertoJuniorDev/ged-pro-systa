import { Inject, Injectable } from '@nestjs/common';
import type { AppearanceSetting } from '@ged/database';
import { DEFAULT_SYSTEM_APPEARANCE, LOGO_BACKGROUND, type LogoBackground } from '@ged/types';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { LogoEditor } from './logo-editor';
import type { LogoFile } from './logo-slots';
import { LogoStorageService } from './logo-storage.service';
import {
  SYSTEM_APPEARANCE_REPOSITORY,
  type ISystemAppearanceRepository,
  type UpdateSystemAppearanceColorsData,
} from './interfaces/system-appearance-repository.interface';

@Injectable()
export class SystemAppearanceService {
  private readonly logo: LogoEditor<AppearanceSetting>;

  constructor(
    @Inject(SYSTEM_APPEARANCE_REPOSITORY)
    private readonly repository: ISystemAppearanceRepository,
    logoStorage: LogoStorageService,
    private readonly auditLogsService: AuditLogsService,
  ) {
    this.logo = new LogoEditor(
      { scope: 'system', entidade: 'appearance_settings' },
      repository,
      logoStorage,
      auditLogsService,
    );
  }

  getSingleton(): Promise<AppearanceSetting> {
    return this.repository.findSingleton();
  }

  async updateColors(
    requesterId: string,
    data: UpdateSystemAppearanceColorsData,
  ): Promise<AppearanceSetting> {
    const existing = await this.repository.findSingleton();
    const updated = await this.repository.updateColors(data);

    void this.auditLogsService.log({
      usuarioId: requesterId,
      acao: 'system_appearance.colors_updated',
      entidade: 'appearance_settings',
      entidadeId: updated.id,
      dadosAnteriores: {
        primaryColor: existing.primaryColor,
        secondaryColor: existing.secondaryColor,
        backgroundColor: existing.backgroundColor,
        useDefaultTheme: existing.useDefaultTheme,
      },
      dadosNovos: {
        primaryColor: updated.primaryColor,
        secondaryColor: updated.secondaryColor,
        backgroundColor: updated.backgroundColor,
        useDefaultTheme: updated.useDefaultTheme,
      },
    });

    return updated;
  }

  /**
   * Valor EFETIVO da aparência do sistema: cores padrão quando `useDefaultTheme` está
   * ligado, cores salvas caso contrário. Usado pelo endpoint público
   * (`GET /public/appearance/system`), que decide o que é realmente renderizado no
   * login. Diferente de `getSingleton()`, que devolve o valor CRU para o admin.
   */
  async getEffectiveAppearance(): Promise<AppearanceSetting> {
    const setting = await this.repository.findSingleton();
    if (!setting.useDefaultTheme) return setting;
    return {
      ...setting,
      primaryColor: DEFAULT_SYSTEM_APPEARANCE.primaryColor,
      secondaryColor: DEFAULT_SYSTEM_APPEARANCE.secondaryColor,
      backgroundColor: DEFAULT_SYSTEM_APPEARANCE.backgroundColor,
    };
  }

  uploadLogo(
    requesterId: string,
    file: Express.Multer.File,
    background: LogoBackground = LOGO_BACKGROUND.LIGHT,
  ): Promise<AppearanceSetting> {
    return this.logo.upload(requesterId, file, background);
  }

  /** Sem `background`, remove os dois e volta à marca padrão. */
  deleteLogo(requesterId: string, background?: LogoBackground): Promise<AppearanceSetting> {
    return this.logo.remove(requesterId, background);
  }

  /** O Logo de um fundo; com um só enviado, ele vale para os dois. */
  getLogoFile(background: LogoBackground = LOGO_BACKGROUND.LIGHT): Promise<LogoFile | null> {
    return this.logo.open(background);
  }
}
