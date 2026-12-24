import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { JwtPayload } from '@ged/types';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ModoUsoService } from './modo-uso.service';
import { ModoUsoResponseDto } from './dto/modo-uso-response.dto';
import { TrocarModoUsoDto } from './dto/trocar-modo-uso.dto';

/** Permissão "trocar modo de uso" (RED → GED). GED → RED exige ainda o Super Admin. */
export const PERMISSAO_TROCAR_MODO_USO = 'MODO_USO_CHANGE';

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

  @Patch()
  @HttpCode(HttpStatus.OK)
  @UseGuards(PermissionsGuard)
  @Permissions(PERMISSAO_TROCAR_MODO_USO)
  @ApiOperation({ summary: 'Trocar o Modo de uso (RED → GED; GED → RED só Super Admin)' })
  @ApiResponse({ status: 200, description: 'Modo de uso trocado' })
  @ApiResponse({ status: 403, description: 'Sem permissão, ou GED → RED por quem não é Super Admin' })
  @ApiResponse({ status: 409, description: 'Já está no modo pedido, ou Empresa não cadastrada' })
  async trocar(
    @Body() dto: TrocarModoUsoDto,
    @CurrentUser() user: JwtPayload,
    @Req() req: HttpRequest,
  ): Promise<ModoUsoResponseDto> {
    const atual = await this.modoUsoService.trocar(dto.modoUso, user, {
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return new ModoUsoResponseDto(atual);
  }
}
