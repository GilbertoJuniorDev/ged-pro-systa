import {
  type CallHandler,
  type ExecutionContext,
  Inject,
  Injectable,
  type NestInterceptor,
  Optional,
  PayloadTooLargeException,
  type Type,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  FileInterceptor,
  type MulterModuleAsyncOptions,
  type MulterModuleOptions,
} from '@nestjs/platform-express';
import { MULTER_MODULE_OPTIONS } from '@nestjs/platform-express/multer/files.constants';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { formatBytes } from '@ged/utils';
import { memoryStorage } from 'multer';
import type { Observable } from 'rxjs';
import { exigirTextoQueSeGrava } from '../pipes/entrada.pipe';
import { LIMITES_PADRAO_DE_UPLOAD, type VariavelDeLimite } from '../../config/env.validation';

/** Para `MulterModule.registerAsync`: o limite de tamanho do módulo vem da configuração validada. */
export function limiteDaConfiguracao(variavel: VariavelDeLimite): MulterModuleAsyncOptions {
  return {
    inject: [ConfigService],
    useFactory: (config: ConfigService): MulterModuleOptions => ({
      limits: { fileSize: config.getOrThrow<number>(variavel) },
    }),
  };
}

// O Multer 2 aceita a opção, mas os tipos do Nest ainda não a declaram.
interface OpcoesDoMulter extends MulterOptions {
  /** Codificação do nome do ficheiro no envio. O navegador usa UTF-8; o padrão do Multer é latin1. */
  readonly defParamCharset?: 'utf8';
}

interface OpcoesDeUpload {
  readonly campo: string;
  /** A variável do limite, a mesma registrada no módulo com `limiteDaConfiguracao`. */
  readonly variavel: VariavelDeLimite;
  /** O que passou do limite, como na mensagem: "O Conteúdo". */
  readonly oQue: string;
  /** Sem `limits`: o tamanho é sempre o do módulo. */
  readonly multer?: Omit<OpcoesDoMulter, 'limits' | 'storage' | 'dest'>;
}

/**
 * Recebe em memória o ficheiro de `campo`, até o limite que o módulo registrou. Sem registro vale
 * o padrão da variável, e um limite inválido impede a API de subir: nunca se recebe sem limite.
 */
export function UploadComLimite({ campo, variavel, oQue, multer }: OpcoesDeUpload): Type<NestInterceptor> {
  @Injectable()
  class UploadComLimiteInterceptor extends FileInterceptor(campo, {
    ...multer,
    storage: memoryStorage(),
  }) {
    private readonly mensagem: string;

    constructor(@Optional() @Inject(MULTER_MODULE_OPTIONS) opcoes?: MulterModuleOptions) {
      const limite = opcoes ? opcoes.limits?.fileSize : LIMITES_PADRAO_DE_UPLOAD[variavel];
      if (limite === undefined || !Number.isInteger(limite) || limite <= 0) {
        throw new Error(`Limite de tamanho inválido para ${variavel}: ${String(limite)}`);
      }
      super({ ...opcoes, limits: { ...opcoes?.limits, fileSize: limite } });
      this.mensagem = `${oQue} passa do limite de ${formatBytes(limite)}.`;
    }

    override async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
      try {
        return await super.intercept(context, {
          handle: () => {
            const { file } = context.switchToHttp().getRequest<{ readonly file?: { readonly originalname: string } }>();
            if (file) exigirTextoQueSeGrava(file.originalname);
            return next.handle();
          },
        });
      } catch (error) {
        // O Nest responde em inglês ao limite do Multer.
        if (error instanceof PayloadTooLargeException) throw new PayloadTooLargeException(this.mensagem);
        throw error;
      }
    }
  }
  return UploadComLimiteInterceptor;
}
