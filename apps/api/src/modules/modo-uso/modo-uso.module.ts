import { Global, Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { CompanyModule } from '../company/company.module';
import { ModoUsoController } from './modo-uso.controller';
import { ModoUsoService } from './modo-uso.service';
import { ModoUsoGuard } from './modo-uso.guard';

/**
 * Global: qualquer módulo pode injetar `ModoUsoService` sem importar este módulo.
 * O `ModoUsoGuard` é registrado como APP_GUARD em `app.module.ts`.
 */
@Global()
@Module({
  imports: [CompanyModule, AuditLogsModule],
  controllers: [ModoUsoController],
  providers: [ModoUsoService, ModoUsoGuard],
  exports: [ModoUsoService, ModoUsoGuard],
})
export class ModoUsoModule {}
