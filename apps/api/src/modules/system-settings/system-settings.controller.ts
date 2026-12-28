import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ROLE } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ExigePermissao } from '../acesso/exige-permissao';
import { UpdateSystemSettingDto } from './dto/update-system-setting.dto';
import { SYSTEM_SETTING_KEYS, SystemSettingsService } from './system-settings.service';

interface SystemSettingResponse {
  readonly key: string;
  readonly value: string | null;
}

/** Dos logs técnicos, que são da Systa. */
const SO_DO_SUPER_ADMIN: readonly string[] = [SYSTEM_SETTING_KEYS.ERROR_ALERT_EMAIL];

function exigirAcessoAChave(key: string, user: JwtPayload): void {
  if (SO_DO_SUPER_ADMIN.includes(key) && user.role !== ROLE.SUPER_ADMIN) {
    throw new ForbiddenException('Você não tem permissão para esta ação');
  }
}

@Controller('system-settings')
@ExigePermissao('EDITAR_CONFIGURACOES')
@UseGuards(JwtAuthGuard)
export class SystemSettingsController {
  constructor(
    private readonly systemSettingsService: SystemSettingsService,
  ) {}

  @Get(':key')
  async findOne(@Param('key') key: string, @CurrentUser() user: JwtPayload): Promise<SystemSettingResponse> {
    exigirAcessoAChave(key, user);
    const value = await this.systemSettingsService.get(key);
    return { key, value };
  }

  @Put(':key')
  @HttpCode(HttpStatus.OK)
  async update(
    @Param('key') key: string,
    @Body() body: UpdateSystemSettingDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<SystemSettingResponse> {
    exigirAcessoAChave(key, user);
    const value = body.value ?? null;
    await this.systemSettingsService.set(key, value);
    return { key, value };
  }
}
