import { Inject, Injectable } from '@nestjs/common';
import type { PortalAppearance } from '@ged/database';
import { DEFAULT_PORTAL_APPEARANCE, LOGO_BACKGROUND, type LogoBackground } from '@ged/types';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { LogoEditor } from './logo-editor';
import type { LogoFile } from './logo-slots';
import { LogoStorageService } from './logo-storage.service';
import {
  PORTAL_APPEARANCE_REPOSITORY,
  type IPortalAppearanceRepository,
  type UpdatePortalAppearanceData,
} from './interfaces/portal-appearance-repository.interface';

@Injectable()
export class PortalAppearanceService {
  private readonly logo: LogoEditor<PortalAppearance>;

  constructor(
    @Inject(PORTAL_APPEARANCE_REPOSITORY)
    private readonly repository: IPortalAppearanceRepository,
    logoStorage: LogoStorageService,
    private readonly auditLogsService: AuditLogsService,
  ) {
    this.logo = new LogoEditor(
      { scope: 'portal', entidade: 'portal_appearances' },
      repository,
      logoStorage,
      auditLogsService,
    );
  }

  getSingleton(): Promise<PortalAppearance> {
    return this.repository.findSingleton();
  }

  async update(
    requesterId: string,
    data: UpdatePortalAppearanceData,
  ): Promise<PortalAppearance> {
    const existing = await this.repository.findSingleton();
    const updated = await this.repository.update(data);

    void this.auditLogsService.log({
      usuarioId: requesterId,
      acao: 'portal_appearance.updated',
      entidade: 'portal_appearances',
      entidadeId: updated.id,
      dadosAnteriores: {
        primaryColor: existing.primaryColor,
        secondaryColor: existing.secondaryColor,
        backgroundColor: existing.backgroundColor,
        heroTitle: existing.heroTitle,
        heroSubtitle: existing.heroSubtitle,
        footerMessage: existing.footerMessage,
        useDefaultTheme: existing.useDefaultTheme,
      },
      dadosNovos: {
        primaryColor: updated.primaryColor,
        secondaryColor: updated.secondaryColor,
        backgroundColor: updated.backgroundColor,
        heroTitle: updated.heroTitle,
        heroSubtitle: updated.heroSubtitle,
        footerMessage: updated.footerMessage,
        useDefaultTheme: updated.useDefaultTheme,
      },
    });

    return updated;
  }

  /**
   * Valor EFETIVO da aparência do portal: cores padrão quando `useDefaultTheme` está
   * ligado, cores salvas caso contrário. Usado pelo endpoint público
   * (`GET /public/appearance/portal`), que decide o que é realmente renderizado no
   * portal. Diferente de `getSingleton()`, que devolve o valor CRU para o admin.
   */
  async getEffectiveAppearance(): Promise<PortalAppearance> {
    const setting = await this.repository.findSingleton();
    if (!setting.useDefaultTheme) return setting;
    return {
      ...setting,
      primaryColor: DEFAULT_PORTAL_APPEARANCE.primaryColor,
      secondaryColor: DEFAULT_PORTAL_APPEARANCE.secondaryColor,
      backgroundColor: DEFAULT_PORTAL_APPEARANCE.backgroundColor,
    };
  }

  uploadLogo(
    requesterId: string,
    file: Express.Multer.File,
    background: LogoBackground = LOGO_BACKGROUND.LIGHT,
  ): Promise<PortalAppearance> {
    return this.logo.upload(requesterId, file, background);
  }

  /** Sem `background`, remove os dois e volta à marca padrão. */
  deleteLogo(requesterId: string, background?: LogoBackground): Promise<PortalAppearance> {
    return this.logo.remove(requesterId, background);
  }

  /** O Logo de um fundo; com um só enviado, ele vale para os dois. */
  getLogoFile(background: LogoBackground = LOGO_BACKGROUND.LIGHT): Promise<LogoFile | null> {
    return this.logo.open(background);
  }
}
