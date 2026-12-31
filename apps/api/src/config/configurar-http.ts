import { ForbiddenException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { CABECALHO_DEPARTAMENTO_ATIVO } from '@ged/types';
import { randomUUID } from 'crypto';
import helmet from 'helmet';
import type { NextFunction, Request, Response } from 'express';
import { TransformInterceptor } from '../common/interceptors/transform.interceptor';
import { EntradaPipe } from '../common/pipes/entrada.pipe';
import type { Env } from './env.validation';

// Configuração HTTP da aplicação, a mesma no bootstrap e nos testes. A ordem dos
// middlewares importa: cabeçalhos de segurança, CORS e, por fim, o request ID.
export function configurarHttp(app: NestExpressApplication): void {
  // Define `req.ip`, usado pelos limites, pelos cadastros do portal e pela Auditoria. É
  // sempre um número de proxies, nunca `true`: só vale o IP anotado por um proxy confiável.
  app.set('trust proxy', app.get(ConfigService).getOrThrow<Env['TRUST_PROXY']>('TRUST_PROXY'));

  app.use(helmet());

  const allowedOrigins = (process.env.APP_URL ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new ForbiddenException('Origem não permitida', { cause: new Error(`Origem recusada: ${origin}`) }));
      }
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', CABECALHO_DEPARTAMENTO_ATIVO],
    credentials: true,
  });

  // Request ID middleware — correlaciona logs entre frontend e backend
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.headers['x-request-id'];
    const id =
      typeof incoming === 'string' && incoming.length > 0
        ? incoming
        : randomUUID();
    req.headers['x-request-id'] = id;
    res.setHeader('X-Request-Id', id);
    next();
  });

  app.useGlobalPipes(
    new EntradaPipe(),
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // AllExceptionsFilter é registrado via APP_FILTER no AppModule (precisa de DI)
  app.useGlobalInterceptors(new TransformInterceptor());
}
