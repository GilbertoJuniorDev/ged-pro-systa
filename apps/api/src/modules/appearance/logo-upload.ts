import { BadRequestException, ParseEnumPipe } from '@nestjs/common';
import { LOGO_BACKGROUND } from '@ged/types';
import { UploadComLimite } from '../../common/upload/upload-com-limite';

/**
 * Recebe o arquivo do campo `logo`. O tipo não é conferido aqui: o que o navegador declara não
 * prova nada, e `LogoStorageService.save` olha o conteúdo.
 */
export const LogoInterceptor = UploadComLimite({
  campo: 'logo',
  variavel: 'BRANDING_LOGO_MAX_SIZE',
  oQue: 'O arquivo do Logo',
});

/** `?background=light|dark`, opcional. */
export const logoBackgroundPipe = new ParseEnumPipe(LOGO_BACKGROUND, {
  optional: true,
  exceptionFactory: () => new BadRequestException('Fundo do Logo inválido: use "light" ou "dark".'),
});
