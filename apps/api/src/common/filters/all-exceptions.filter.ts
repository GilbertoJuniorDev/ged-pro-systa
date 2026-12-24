import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { JwtPayload } from '@ged/types';
import { comoExcecaoHttp } from './erro-do-pedido';
import { errorDetails } from './error-details';
import { pilhaComCausas } from './pilha-com-causas';
import { ErrorLogsService } from '../../modules/error-logs/error-logs.service';
import {
  ERROR_LOG_LEVEL,
  ERROR_LOG_SOURCE,
  type ErrorLogLevel,
} from '../../modules/error-logs/schemas/error-log.schema';

interface AuthedRequest extends Request {
  user?: JwtPayload;
  id?: string;
}

const MENSAGEM_DE_ERRO_INTERNO = 'Erro interno do servidor';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly errorLogsService: ErrorLogsService) {}

  catch(lancado: unknown, host: ArgumentsHost): void {
    const exception = comoExcecaoHttp(lancado);
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<AuthedRequest>();

    const isHttp = exception instanceof HttpException;
    const statusCode = isHttp
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse = isHttp ? exception.getResponse() : null;

    // O cliente só recebe a mensagem de uma exceção HTTP, escrita para ele. A de qualquer
    // outra pode descrever a infraestrutura: fica no log.
    const message = isHttp ? mensagemHttp(exception) : MENSAGEM_DE_ERRO_INTERNO;
    const mensagemDoLog = isHttp ? String(message) : mensagemOriginal(exception);
    const pilha = pilhaComCausas(exception);

    const code = isHttp
      ? exception.name.replace('Exception', '').toUpperCase()
      : 'INTERNAL_SERVER_ERROR';

    const level: ErrorLogLevel = !isHttp
      ? ERROR_LOG_LEVEL.FATAL
      : statusCode >= 500
        ? ERROR_LOG_LEVEL.ERROR
        : ERROR_LOG_LEVEL.WARN;

    // Resposta — mantém contrato existente
    response.status(statusCode).json({
      success: false,
      error: {
        code,
        message,
        statusCode,
        ...errorDetails(exceptionResponse),
      },
      timestamp: new Date().toISOString(),
    });

    // Persistência — fail-safe; service nunca lança
    void this.errorLogsService
      .log({
        source: ERROR_LOG_SOURCE.API,
        level,
        message: mensagemDoLog,
        stack: pilha,
        code,
        statusCode,
        method: request.method,
        url: semToken(request.originalUrl ?? request.url),
        userAgent: request.headers['user-agent'],
        ip: request.ip,
        userId: request.user?.sub,
        userEmail: request.user?.email,
        requestId:
          (request.headers['x-request-id'] as string | undefined) ??
          request.id,
      })
      .catch((err) => {
        this.logger.error(
          `Falha ao logar exceção: ${err instanceof Error ? err.message : String(err)}`,
        );
      });

    // Log estruturado no stdout para tail/observabilidade local
    if (level !== ERROR_LOG_LEVEL.WARN) {
      this.logger.error(
        `${request.method} ${semToken(request.url)} → ${statusCode} ${code}: ${mensagemDoLog}`,
        pilha,
      );
    }
  }
}

// O download do portal leva o token no próprio link.
function semToken(url: string): string {
  return url.replace(/([?&]token=)[^&]*/gi, '$1[REDACTED]');
}

// Na validação de um DTO é uma lista, com uma mensagem por campo.
function mensagemHttp(exception: HttpException): unknown {
  const resposta = exception.getResponse();
  if (typeof resposta === 'string') return resposta;
  return ('message' in resposta ? resposta.message : undefined) ?? exception.message;
}

// Nunca vazia: o error log exige uma mensagem.
function mensagemOriginal(exception: unknown): string {
  if (!(exception instanceof Error)) return String(exception);
  return exception.message || exception.name;
}
