import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ModoUsoService } from './modo-uso.service';
import { ModoUsoResponseDto } from './dto/modo-uso-response.dto';

@ApiTags('modo-uso')
@ApiBearerAuth()
@Controller('modo-uso')
export class ModoUsoController {
  constructor(private readonly modoUsoService: ModoUsoService) {}

  @Get()
  @ApiOperation({ summary: 'Retornar o Modo de uso (RED/GED) atual da instância' })
  @ApiResponse({ status: 200, description: 'Modo de uso atual' })
  async obter(): Promise<ModoUsoResponseDto> {
    return new ModoUsoResponseDto(await this.modoUsoService.obterModoAtual());
  }
}
