import { LOGO_BACKGROUND, type LogoBackground } from '@ged/types';
import type { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  logoColumnsFor,
  logoPathOf,
  logoPaths,
  noLogoColumns,
  openLogo,
  type LogoColumns,
  type LogoFile,
  type UpdateLogoData,
} from './logo-slots';
import type { LogoStorageService } from './logo-storage.service';

interface LogoSetting extends LogoColumns {
  readonly id: string;
  readonly logoVersion: number;
}

interface LogoRepository<TSetting extends LogoSetting> {
  findSingleton(): Promise<TSetting>;
  updateLogo(data: UpdateLogoData): Promise<TSetting>;
}

/** De quem é o Logo: a pasta dos arquivos e o registro na Auditoria. */
type LogoOwner =
  | { readonly scope: 'system'; readonly entidade: 'appearance_settings' }
  | { readonly scope: 'portal'; readonly entidade: 'portal_appearances' };

/** Enviar, remover e abrir o Logo — a mesma regra na Aparência do Sistema e na do Portal. */
export class LogoEditor<TSetting extends LogoSetting> {
  constructor(
    private readonly owner: LogoOwner,
    private readonly repository: LogoRepository<TSetting>,
    private readonly storage: LogoStorageService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async upload(
    requesterId: string,
    file: Express.Multer.File,
    background: LogoBackground,
  ): Promise<TSetting> {
    const existing = await this.repository.findSingleton();
    const saved = await this.storage.save(this.owner.scope, file);

    let updated: TSetting;
    try {
      updated = await this.repository.updateLogo({
        ...logoColumnsFor(background, saved),
        logoVersion: existing.logoVersion + 1,
      });
    } catch (error) {
      await this.storage.delete(saved.path);
      throw error;
    }

    this.afterChange(requesterId, 'logo_updated', existing, updated, [background]);
    return updated;
  }

  /** Sem `background`, remove os dois e volta à marca padrão. */
  async remove(requesterId: string, background?: LogoBackground): Promise<TSetting> {
    const backgrounds = background ? [background] : Object.values(LOGO_BACKGROUND);
    const existing = await this.repository.findSingleton();
    const updated = await this.repository.updateLogo({
      ...noLogoColumns(backgrounds),
      logoVersion: existing.logoVersion + 1,
    });

    this.afterChange(requesterId, 'logo_removed', existing, updated, backgrounds);
    return updated;
  }

  /** O Logo de um fundo; com um só enviado, ele vale para os dois. */
  async open(background: LogoBackground): Promise<LogoFile | null> {
    return openLogo(this.storage, await this.repository.findSingleton(), background);
  }

  /** Depois de gravada a troca: apaga os arquivos que saíram e registra na Auditoria. */
  private afterChange(
    requesterId: string,
    action: 'logo_updated' | 'logo_removed',
    existing: TSetting,
    updated: TSetting,
    backgrounds: readonly LogoBackground[],
  ): void {
    for (const background of backgrounds) {
      const oldPath = logoPathOf(existing, background);
      if (oldPath) this.storage.deleteInBackground(oldPath);
    }

    void this.auditLogs.log({
      usuarioId: requesterId,
      acao: `${this.owner.scope}_appearance.${action}`,
      entidade: this.owner.entidade,
      entidadeId: updated.id,
      dadosAnteriores: logoPaths(existing, backgrounds),
      dadosNovos: logoPaths(updated, backgrounds),
    });
  }
}
