import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ROLE } from '@ged/database';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { PerfilResponseDto } from './dto/perfil-response.dto';
import { PerfisService } from './perfis.service';

@ApiTags('perfis')
@ApiBearerAuth()
@Controller('perfis')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PerfisController {
  constructor(private readonly perfisService: PerfisService) {}

  @Get()
  @Roles(ROLE.ADMIN)
  @ApiOperation({ summary: 'Listar os perfis e o que cada um permite' })
  @ApiResponse({ status: 200, description: 'Perfis da empresa e do departamento' })
  async findAll(): Promise<PerfilResponseDto[]> {
    const perfis = await this.perfisService.findAll();
    return perfis.map((perfil) => new PerfilResponseDto(perfil));
  }
}
