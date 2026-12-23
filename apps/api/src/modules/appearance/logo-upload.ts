import {
  BadRequestException,
  type CallHandler,
  type ExecutionContext,
  Injectable,
  ParseEnumPipe,
  PayloadTooLargeException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Observable } from 'rxjs';
import { LOGO_BACKGROUND } from '@ged/types';

// Os decorators do Multer rodam na definição da classe, antes do DI do Nest: por isso
// BRANDING_LOGO_MAX_SIZE vem de process.env e não do ConfigService (como MAX_FILE_SIZE em
// documents.controller.ts).
const MAX_LOGO_SIZE = Number(process.env['BRANDING_LOGO_MAX_SIZE']) || 2_097_152;

const megabytes = (MAX_LOGO_SIZE / 1_048_576).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const LOGO_TOO_LARGE_MESSAGE = `O arquivo do Logo passa do limite de ${megabytes} MB.`;

/**
 * Recebe o arquivo do campo `logo`. O tipo não é conferido aqui: o que o navegador declara não
 * prova nada, e `LogoStorageService.save` olha o conteúdo.
 */
@Injectable()
export class LogoInterceptor extends FileInterceptor('logo', {
  storage: memoryStorage(),
  limits: { fileSize: MAX_LOGO_SIZE },
}) {
  override async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      return await super.intercept(context, next);
    } catch (error) {
      // O Nest responde em inglês ao limite do Multer.
      if (error instanceof PayloadTooLargeException) throw new PayloadTooLargeException(LOGO_TOO_LARGE_MESSAGE);
      throw error;
    }
  }
}

/** `?background=light|dark`, opcional. */
export const logoBackgroundPipe = new ParseEnumPipe(LOGO_BACKGROUND, {
  optional: true,
  exceptionFactory: () => new BadRequestException('Fundo do Logo inválido: use "light" ou "dark".'),
});
