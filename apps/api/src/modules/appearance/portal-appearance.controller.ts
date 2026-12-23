import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PortalAppearance } from '@ged/database';
import type { JwtPayload, LogoBackground } from '@ged/types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { LogoInterceptor, logoBackgroundPipe } from './logo-upload';
import { PortalAppearanceService } from './portal-appearance.service';
import { UpdatePortalAppearanceDto } from './dto/update-portal-appearance.dto';
import { PortalAppearanceResponseDto } from './dto/portal-appearance-response.dto';

@ApiTags('appearance')
@ApiBearerAuth()
@Controller('admin/appearance/portal')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PortalAppearanceController {
  constructor(private readonly portalAppearanceService: PortalAppearanceService) {}

  @Get()
  @Permissions('SETTINGS_VIEW')
  @ApiOperation({ summary: 'Obter a aparência do portal público (cores + Logos + textos)' })
  async findOne(): Promise<PortalAppearanceResponseDto> {
    const setting = await this.portalAppearanceService.getSingleton();
    return this.toResponse(setting);
  }

  @Put()
  @HttpCode(HttpStatus.OK)
  @Permissions('SETTINGS_EDIT')
  @ApiOperation({ summary: 'Atualizar cores e textos do portal público' })
  async update(
    @Body() dto: UpdatePortalAppearanceDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PortalAppearanceResponseDto> {
    const setting = await this.portalAppearanceService.update(user.sub, dto);
    return this.toResponse(setting);
  }

  @Post('logo')
  @HttpCode(HttpStatus.OK)
  @Permissions('SETTINGS_EDIT')
  @UseInterceptors(LogoInterceptor)
  @ApiOperation({ summary: 'Enviar o Logo do portal público (PNG ou WebP) para um dos fundos; sem `background`, o claro' })
  async uploadLogo(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: JwtPayload,
    @Query('background', logoBackgroundPipe) background?: LogoBackground,
  ): Promise<PortalAppearanceResponseDto> {
    if (!file) throw new BadRequestException('Arquivo é obrigatório');
    const setting = await this.portalAppearanceService.uploadLogo(user.sub, file, background);
    return this.toResponse(setting);
  }

  @Delete('logo')
  @HttpCode(HttpStatus.OK)
  @Permissions('SETTINGS_EDIT')
  @ApiOperation({ summary: 'Remover o Logo de um dos fundos; sem `background`, os dois (volta à marca padrão)' })
  async deleteLogo(
    @CurrentUser() user: JwtPayload,
    @Query('background', logoBackgroundPipe) background?: LogoBackground,
  ): Promise<PortalAppearanceResponseDto> {
    const setting = await this.portalAppearanceService.deleteLogo(user.sub, background);
    return this.toResponse(setting);
  }

  private toResponse(setting: PortalAppearance): PortalAppearanceResponseDto {
    return new PortalAppearanceResponseDto(setting);
  }
}
