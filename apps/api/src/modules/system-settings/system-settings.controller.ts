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
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { JwtPayload } from '@ged/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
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

@ApiTags('system-settings')
@ApiBearerAuth()
@Controller('system-settings')
@ExigePermissao('EDITAR_CONFIGURACOES')
@UseGuards(JwtAuthGuard)
export class SystemSettingsController {
  constructor(
    private readonly systemSettingsService: SystemSettingsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get(':key')
  @ApiOperation({ summary: 'Ler uma configuração do sistema' })
  @ApiResponse({ status: 200, description: 'Chave e valor; valor nulo se não foi definida' })
  @ApiResponse({ status: 403, description: 'Falta a permissão, ou a configuração é só do Super Admin' })
  @ApiResponse({ status: 404, description: 'Configuração não encontrada' })
  async findOne(@Param('key') pedida: string, @CurrentUser() user: JwtPayload): Promise<SystemSettingResponse> {
    const key = chaveDe(pedida, user);
    const value = await this.systemSettingsService.get(key);
    return { key, value };
  }

  @Put(':key')
  @ApiOperation({ summary: 'Mudar uma configuração do sistema' })
  @ApiResponse({ status: 200, description: 'Chave e valor gravados' })
  @ApiResponse({ status: 403, description: 'Falta a permissão, ou a configuração é só do Super Admin' })
  @ApiResponse({ status: 404, description: 'Configuração não encontrada' })
  @HttpCode(HttpStatus.OK)
  async update(
    @Req() req: HttpRequest,
    @Param('key') pedida: string,
    @Body() body: UpdateSystemSettingDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<SystemSettingResponse> {
    const key = chaveDe(pedida, user);
    const value = body.value ?? null;
    const anterior = await this.systemSettingsService.get(key);
    await this.systemSettingsService.set(key, value);
    // Uma configuração que guarde segredo não pode ir para cá com o valor.
    void this.auditLogsService.log({
      usuarioId: user.sub,
      acao: 'ATUALIZAR_CONFIGURACAO',
      entidade: 'SystemSetting',
      entidadeId: key,
      dadosAnteriores: { [key]: anterior },
      dadosNovos: { [key]: value },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return { key, value };
  }
}
