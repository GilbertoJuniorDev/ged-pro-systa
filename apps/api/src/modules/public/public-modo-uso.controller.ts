import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { PublicModoUsoDto } from '@ged/types';
import { Public } from '../../common/decorators/public.decorator';
import { ModoUsoService } from '../modo-uso/modo-uso.service';

@ApiTags('public-modo-uso')
@Controller('public/modo-uso')
export class PublicModoUsoController {
  constructor(private readonly modoUsoService: ModoUsoService) {}

  /** Só o modo: `modoAlteradoEm` e a falta de Empresa cadastrada não são para quem não entrou. */
  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get()
  @ApiOperation({ summary: 'Modo de uso (RED/GED) — leitura anônima para o selo do login' })
  @ApiResponse({ status: 200, description: 'Somente o Modo de uso' })
  async obter(): Promise<PublicModoUsoDto> {
    const { modoUso } = await this.modoUsoService.obterModoAtual();
    return { modoUso };
  }
}
