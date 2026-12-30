import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import type { JwtPayload } from '@ged/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ExigePermissao } from '../acesso/exige-permissao';
import { UpdateSystemSettingDto } from './dto/update-system-setting.dto';
import { SYSTEM_SETTING_KEYS, SystemSettingsService, type SystemSettingKey } from './system-settings.service';

interface SystemSettingResponse {
  readonly key: string;
  readonly value: string | null;
}

/** Dos logs técnicos, que são da Systa. */
const SO_DO_SUPER_ADMIN: readonly SystemSettingKey[] = [SYSTEM_SETTING_KEYS.ERROR_ALERT_EMAIL];

/** A chave pedida, se a configuração existe e é de quem pede. */
function chaveDe(pedida: string, user: JwtPayload): SystemSettingKey {
  const key = Object.values(SYSTEM_SETTING_KEYS).find((conhecida) => conhecida === pedida);
  if (key === undefined) throw new NotFoundException('Configuração não encontrada');
  if (SO_DO_SUPER_ADMIN.includes(key) && !user.superAdmin) {
    throw new ForbiddenException('Você não tem permissão para esta ação');
  }
  return key;
}

@Controller('system-settings')
@ExigePermissao('EDITAR_CONFIGURACOES')
@UseGuards(JwtAuthGuard)
export class SystemSettingsController {
  constructor(
    private readonly systemSettingsService: SystemSettingsService,
  ) {}

  @Get(':key')
  async findOne(@Param('key') pedida: string, @CurrentUser() user: JwtPayload): Promise<SystemSettingResponse> {
    const key = chaveDe(pedida, user);
    const value = await this.systemSettingsService.get(key);
    return { key, value };
  }

  @Put(':key')
  @HttpCode(HttpStatus.OK)
  async update(
    @Param('key') pedida: string,
    @Body() body: UpdateSystemSettingDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<SystemSettingResponse> {
    const key = chaveDe(pedida, user);
    const value = body.value ?? null;
    await this.systemSettingsService.set(key, value);
    return { key, value };
  }
}
