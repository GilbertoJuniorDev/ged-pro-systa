import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { JwtPayload, OpcoesDeAcessoDto } from '@ged/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { QueryOpcoesDeAcessoDto } from './dto/query-opcoes-de-acesso.dto';
import { OpcoesDeAcessoService } from './opcoes-de-acesso.service';

@ApiTags('documents')
@ApiBearerAuth()
@Controller('documents/opcoes-de-acesso')
@UseGuards(JwtAuthGuard)
export class OpcoesDeAcessoController {
  constructor(private readonly opcoesDeAcessoService: OpcoesDeAcessoService) {}

  @Get()
  @ApiOperation({ summary: 'Departamentos e pessoas a liberar ao mudar o Nível de acesso, e quem abre os Sigilosos' })
  @ApiResponse({ status: 200, description: 'Opções, por nome' })
  @ApiResponse({ status: 403, description: 'No permission to manage the level in the departamento' })
  opcoes(
    @Query() { departamentoId }: QueryOpcoesDeAcessoDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<OpcoesDeAcessoDto> {
    return this.opcoesDeAcessoService.opcoes(departamentoId ?? null, user);
  }
}
