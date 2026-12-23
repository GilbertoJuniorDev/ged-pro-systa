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
import type { AppearanceSetting } from '@ged/database';
import type { JwtPayload, LogoBackground } from '@ged/types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { LogoInterceptor, logoBackgroundPipe } from './logo-upload';
import { SystemAppearanceService } from './system-appearance.service';
import { UpdateSystemAppearanceDto } from './dto/update-system-appearance.dto';
import { SystemAppearanceResponseDto } from './dto/system-appearance-response.dto';

@ApiTags('appearance')
@ApiBearerAuth()
@Controller('admin/appearance/system')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SystemAppearanceController {
  constructor(private readonly systemAppearanceService: SystemAppearanceService) {}

  @Get()
  @Permissions('SETTINGS_VIEW')
  @ApiOperation({ summary: 'Obter a aparência do sistema (cores + Logos)' })
  async findOne(): Promise<SystemAppearanceResponseDto> {
    const setting = await this.systemAppearanceService.getSingleton();
    return this.toResponse(setting);
  }

  @Put()
  @HttpCode(HttpStatus.OK)
  @Permissions('SETTINGS_EDIT')
  @ApiOperation({ summary: 'Atualizar a paleta de cores do sistema' })
  async update(
    @Body() dto: UpdateSystemAppearanceDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<SystemAppearanceResponseDto> {
    const setting = await this.systemAppearanceService.updateColors(user.sub, dto);
    return this.toResponse(setting);
  }

  @Post('logo')
  @HttpCode(HttpStatus.OK)
  @Permissions('SETTINGS_EDIT')
  @UseInterceptors(LogoInterceptor)
  @ApiOperation({ summary: 'Enviar o Logo do sistema (PNG ou WebP) para um dos fundos; sem `background`, o claro' })
  async uploadLogo(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: JwtPayload,
    @Query('background', logoBackgroundPipe) background?: LogoBackground,
  ): Promise<SystemAppearanceResponseDto> {
    if (!file) throw new BadRequestException('Arquivo é obrigatório');
    const setting = await this.systemAppearanceService.uploadLogo(user.sub, file, background);
    return this.toResponse(setting);
  }

  @Delete('logo')
  @HttpCode(HttpStatus.OK)
  @Permissions('SETTINGS_EDIT')
  @ApiOperation({ summary: 'Remover o Logo de um dos fundos; sem `background`, os dois (volta à marca padrão)' })
  async deleteLogo(
    @CurrentUser() user: JwtPayload,
    @Query('background', logoBackgroundPipe) background?: LogoBackground,
  ): Promise<SystemAppearanceResponseDto> {
    const setting = await this.systemAppearanceService.deleteLogo(user.sub, background);
    return this.toResponse(setting);
  }

  private toResponse(setting: AppearanceSetting): SystemAppearanceResponseDto {
    return new SystemAppearanceResponseDto(setting);
  }
}
