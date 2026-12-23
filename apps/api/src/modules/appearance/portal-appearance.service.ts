import { Inject, Injectable } from '@nestjs/common';
import type { PortalAppearance } from '@ged/database';
import { DEFAULT_PORTAL_APPEARANCE, LOGO_BACKGROUND, type LogoBackground } from '@ged/types';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { logoColumnsFor, logoPathOf, logoPaths, noLogoColumns, openLogo, type LogoFile } from './logo-slots';
import { LogoStorageService } from './logo-storage.service';
import {
  PORTAL_APPEARANCE_REPOSITORY,
  type IPortalAppearanceRepository,
  type UpdatePortalAppearanceData,
} from './interfaces/portal-appearance-repository.interface';

@Injectable()
export class PortalAppearanceService {
  constructor(
    @Inject(PORTAL_APPEARANCE_REPOSITORY)
    private readonly repository: IPortalAppearanceRepository,
    private readonly logoStorage: LogoStorageService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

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

  async uploadLogo(
    requesterId: string,
    file: Express.Multer.File,
    background: LogoBackground = LOGO_BACKGROUND.LIGHT,
  ): Promise<PortalAppearance> {
    const existing = await this.repository.findSingleton();
    const saved = await this.logoStorage.save('portal', file);

    let updated: PortalAppearance;
    try {
      updated = await this.repository.updateLogo({
        ...logoColumnsFor(background, saved),
        logoVersion: existing.logoVersion + 1,
      });
    } catch (error) {
      await this.logoStorage.delete(saved.path);
      throw error;
    }

    this.afterLogoChange(requesterId, 'logo_updated', existing, updated, [background]);
    return updated;
  }

  /** Sem `background`, remove os dois e volta à marca padrão. */
  async deleteLogo(requesterId: string, background?: LogoBackground): Promise<PortalAppearance> {
    const backgrounds = background ? [background] : Object.values(LOGO_BACKGROUND);
    const existing = await this.repository.findSingleton();
    const updated = await this.repository.updateLogo({
      ...noLogoColumns(backgrounds),
      logoVersion: existing.logoVersion + 1,
    });

    this.afterLogoChange(requesterId, 'logo_removed', existing, updated, backgrounds);
    return updated;
  }

  /** O Logo de um fundo; com um só enviado, ele vale para os dois. */
  async getLogoFile(background: LogoBackground = LOGO_BACKGROUND.LIGHT): Promise<LogoFile | null> {
    return openLogo(this.logoStorage, await this.repository.findSingleton(), background);
  }

  /** Depois de gravada a troca: apaga os arquivos que saíram e registra na Auditoria. */
  private afterLogoChange(
    requesterId: string,
    action: 'logo_updated' | 'logo_removed',
    existing: PortalAppearance,
    updated: PortalAppearance,
    backgrounds: readonly LogoBackground[],
  ): void {
    for (const background of backgrounds) {
      const oldPath = logoPathOf(existing, background);
      if (oldPath) this.logoStorage.deleteInBackground(oldPath);
    }

    void this.auditLogsService.log({
      usuarioId: requesterId,
      acao: `portal_appearance.${action}`,
      entidade: 'portal_appearances',
      entidadeId: updated.id,
      dadosAnteriores: logoPaths(existing, backgrounds),
      dadosNovos: logoPaths(updated, backgrounds),
    });
  }
}
