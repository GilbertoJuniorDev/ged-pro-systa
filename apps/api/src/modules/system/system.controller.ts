import { Controller, Get } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { SoSuperAdmin } from '../acesso/so-super-admin';
import { SystemService } from './system.service';
import {
  SystemVersionDto,
  AdminSystemVersionDto,
} from './dto/system-version.dto';
import { SystemResourcesDto } from './dto/system-resources.dto';

@ApiTags('system')
@ApiBearerAuth()
@Controller('system')
export class SystemController {
  constructor(private readonly systemService: SystemService) {}

  @Get('health')
  @Public()
  @ApiOperation({ summary: 'Health check do serviço' })
  @ApiResponse({ status: 200, description: 'Serviço disponível' })
  health(): { status: string } {
    return { status: 'ok' };
  }

  @Get('version')
  @ApiOperation({ summary: 'Retorna o nome e a versão do sistema, sem detalhes de ambiente' })
  @ApiResponse({ status: 200, type: SystemVersionDto, description: 'Versão do sistema' })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  getVersion(): SystemVersionDto {
    return this.systemService.getVersion();
  }

  @Get('version/admin')
  @SoSuperAdmin()
  @ApiOperation({ summary: 'Retorna informações técnicas completas do sistema (só o Super Admin)' })
  @ApiResponse({ status: 200, type: AdminSystemVersionDto, description: 'Informações técnicas completas' })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  @ApiResponse({ status: 403, description: 'Acesso só do Super Admin' })
  getAdminVersion(): Promise<AdminSystemVersionDto> {
    return this.systemService.getAdminVersion();
  }

  @Get('resources')
  @SoSuperAdmin()
  @ApiOperation({ summary: 'Retorna uso de CPU, memória e disco do servidor (só o Super Admin)' })
  @ApiResponse({ status: 200, type: SystemResourcesDto, description: 'Uso de recursos do servidor' })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  @ApiResponse({ status: 403, description: 'Acesso só do Super Admin' })
  getResources(): Promise<SystemResourcesDto> {
    return this.systemService.getResources();
  }
}
