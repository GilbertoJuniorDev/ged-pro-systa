import { Global, Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { CompanyModule } from '../company/company.module';
import { UserPermissionsModule } from '../user-permissions/user-permissions.module';
import { ModoUsoController } from './modo-uso.controller';
import { ModoUsoService } from './modo-uso.service';
import { ModoUsoGuard } from './modo-uso.guard';

/**
 * Global: qualquer módulo pode injetar `ModoUsoService` sem importar este módulo.
 * O `ModoUsoGuard` é registrado como APP_GUARD em `app.module.ts`.
 */
@Global()
@Module({
  imports: [CompanyModule, AuditLogsModule, UserPermissionsModule],
  controllers: [ModoUsoController],
  providers: [ModoUsoService, ModoUsoGuard, PermissionsGuard],
  exports: [ModoUsoService, ModoUsoGuard],
})
export class ModoUsoModule {}
