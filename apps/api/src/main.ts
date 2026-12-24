import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { runMigrationsWithLock } from '@ged/database';
import { PRODUCT_NAME } from '@ged/types';
import { AppModule } from './app.module';
import { configurarHttp } from './config/configurar-http';
import { seedAdmin } from './database/seeds/admin.seed';
import { seedPermissions } from './database/seeds/permissions.seed';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  await runMigrationsWithLock(app.get(DataSource));

  configurarHttp(app);

  if (process.env.NODE_ENV !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle(`${PRODUCT_NAME} API`)
      .setDescription(
        'API do Sistema de Gerenciamento Eletrônico de Documentos',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = process.env.PORT ?? 3333;
  await app.listen(port);

  if (process.env.NODE_ENV !== 'production' || process.env.SEED_ADMIN === 'true') {
    const dataSource = app.get(DataSource);
    await seedAdmin(dataSource);
    await seedPermissions(dataSource);
  }

  const logger = new Logger('Bootstrap');
  logger.log(`${PRODUCT_NAME} API rodando na porta ${port}`);
}

void bootstrap().catch((err) => {
  new Logger('Bootstrap').error(err);
  process.exit(1);
});

