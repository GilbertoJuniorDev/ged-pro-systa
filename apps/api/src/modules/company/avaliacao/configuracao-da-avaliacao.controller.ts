import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { ConfiguracaoDaAvaliacao, JwtPayload } from '@ged/types';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { ExigePermissao } from '../../acesso/exige-permissao';
import { ConfiguracaoDaAvaliacaoService } from './configuracao-da-avaliacao.service';
import { ConfiguracaoDaAvaliacaoDto } from './dto/configuracao-da-avaliacao.dto';

@ApiTags('company-avaliacao')
@ApiBearerAuth()
@Controller('company/avaliacao')
@ExigePermissao('EDITAR_CONFIGURACOES')
@UseGuards(JwtAuthGuard)
export class ConfiguracaoDaAvaliacaoController {
  constructor(private readonly service: ConfiguracaoDaAvaliacaoService) {}

  @Get()
  @ApiOperation({ summary: 'Comissão de avaliação and Edital settings; the defaults if never set' })
  ler(): Promise<ConfiguracaoDaAvaliacao> {
    return this.service.ler();
  }

  @Put()
  @ApiOperation({ summary: 'Replace the Comissão de avaliação and the Edital settings' })
  @ApiResponse({ status: 409, description: 'The company data is not registered yet' })
  gravar(@Body() dto: ConfiguracaoDaAvaliacaoDto, @CurrentUser() user: JwtPayload): Promise<ConfiguracaoDaAvaliacao> {
    return this.service.gravar(dto, user.sub);
  }
}
