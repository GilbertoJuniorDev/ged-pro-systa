import { Controller, Get, NotFoundException, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Readable } from 'node:stream';
import type { Response } from 'express';
import type { LogoBackground, PortalAppearanceDto, SystemAppearanceDto } from '@ged/types';
import { Public } from '../../common/decorators/public.decorator';
import { logoPresence, type LogoFile } from '../appearance/logo-slots';
import { logoBackgroundPipe } from '../appearance/logo-upload';
import { SystemAppearanceService } from '../appearance/system-appearance.service';
import { PortalAppearanceService } from '../appearance/portal-appearance.service';

// Leitura de configuração é generosa (renderizada em toda navegação de login/portal).
const APPEARANCE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };
// Binário do logo é servido sempre com `?v=<logoVersion>` (cache-busting) — o navegador
// já resolve a maior parte das repetições via Cache-Control, então pode ser mais generoso.
const LOGO_THROTTLE = { default: { limit: 60, ttl: 60_000 } };

@ApiTags('public-appearance')
@Controller('public/appearance')
export class PublicAppearanceController {
  constructor(
    private readonly systemAppearanceService: SystemAppearanceService,
    private readonly portalAppearanceService: PortalAppearanceService,
  ) {}

  @Public()
  @Throttle(APPEARANCE_THROTTLE)
  @Get('system')
  @ApiOperation({ summary: 'Aparência do sistema (cores + logo) — leitura anônima para o login' })
  async system(): Promise<SystemAppearanceDto> {
    const setting = await this.systemAppearanceService.getEffectiveAppearance();
    return {
      primaryColor: setting.primaryColor,
      secondaryColor: setting.secondaryColor,
      backgroundColor: setting.backgroundColor,
      ...logoPresence(setting),
      updatedAt: setting.updatedAt.toISOString(),
    };
  }

  @Public()
  @Throttle(LOGO_THROTTLE)
  @Get('system/logo')
  @ApiOperation({ summary: 'Binário do Logo do sistema para um dos fundos; com um só enviado, ele vale para os dois' })
  @ApiResponse({ status: 404, description: 'Nenhum logo configurado' })
  async systemLogo(
    @Res({ passthrough: true }) res: Response,
    @Query('background', logoBackgroundPipe) background?: LogoBackground,
  ): Promise<StreamableFile> {
    const file = await this.systemAppearanceService.getLogoFile(background);
    return streamLogo(file, res);
  }

  @Public()
  @Throttle(APPEARANCE_THROTTLE)
  @Get('portal')
  @ApiOperation({ summary: 'Aparência do portal público (cores + logo + textos)' })
  async portal(): Promise<PortalAppearanceDto> {
    const setting = await this.portalAppearanceService.getEffectiveAppearance();
    return {
      primaryColor: setting.primaryColor,
      secondaryColor: setting.secondaryColor,
      backgroundColor: setting.backgroundColor,
      ...logoPresence(setting),
      heroTitle: setting.heroTitle,
      heroSubtitle: setting.heroSubtitle,
      footerMessage: setting.footerMessage,
      updatedAt: setting.updatedAt.toISOString(),
    };
  }

  @Public()
  @Throttle(LOGO_THROTTLE)
  @Get('portal/logo')
  @ApiOperation({ summary: 'Binário do Logo do portal público para um dos fundos; com um só enviado, ele vale para os dois' })
  @ApiResponse({ status: 404, description: 'Nenhum logo configurado' })
  async portalLogo(
    @Res({ passthrough: true }) res: Response,
    @Query('background', logoBackgroundPipe) background?: LogoBackground,
  ): Promise<StreamableFile> {
    const file = await this.portalAppearanceService.getLogoFile(background);
    return streamLogo(file, res);
  }
}

function streamLogo(file: LogoFile | null, res: Response): StreamableFile {
  if (!file) {
    throw new NotFoundException('Nenhum logo configurado');
  }
  // A URL é sempre montada com `?v=<logoVersion>` (cache-busting) pelo frontend —
  // uma vez publicada, aquela versão nunca muda, então pode ser cacheada indefinidamente.
  // O web (outra origem) carrega o Logo direto da API via <img>; o `same-origin` global
  // do helmet faria o navegador bloquear a imagem. Só o binário do Logo — público e sem
  // dado sensível — é liberado; o resto da API mantém `same-origin`.
  res.set({
    'Content-Type': file.mimeType,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  });
  return new StreamableFile(file.stream as Readable);
}
