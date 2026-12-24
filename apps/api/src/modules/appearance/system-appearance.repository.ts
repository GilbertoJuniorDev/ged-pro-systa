import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppearanceSetting } from '@ged/database';
import type {
  ISystemAppearanceRepository,
  UpdateSystemAppearanceColorsData,
} from './interfaces/system-appearance-repository.interface';
import type { UpdateLogoData } from './logo-slots';

@Injectable()
export class SystemAppearanceRepository implements ISystemAppearanceRepository {
  constructor(
    @InjectRepository(AppearanceSetting)
    private readonly repo: Repository<AppearanceSetting>,
  ) {}

  async findSingleton(): Promise<AppearanceSetting> {
    return this.repo.findOneOrFail({ where: {} });
  }

  async updateColors(data: UpdateSystemAppearanceColorsData): Promise<AppearanceSetting> {
    const existing = await this.findSingleton();
    await this.repo.update(existing.id, {
      primaryColor: data.primaryColor,
      secondaryColor: data.secondaryColor,
      backgroundColor: data.backgroundColor,
      useDefaultTheme: data.useDefaultTheme,
    });
    return this.repo.findOneOrFail({ where: { id: existing.id } });
  }

  async updateLogo(data: UpdateLogoData): Promise<AppearanceSetting> {
    const existing = await this.findSingleton();
    await this.repo.update(existing.id, data);
    return this.repo.findOneOrFail({ where: { id: existing.id } });
  }
}
