import { Module as NestModule } from '@nestjs/common';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { ClassesModule } from '../classes/classes.module';
import { DocumentsModule } from '../documents/documents.module';
import { DossiesModule } from '../dossies/dossies.module';
import { UserDepartmentsModule } from '../user-departments/user-departments.module';
import { UserPermissionsModule } from '../user-permissions/user-permissions.module';
import { ClassificarDocumentosController } from './classificar-documentos.controller';
import { ClassificarDocumentosService } from './classificar-documentos.service';
import { ClassificarEmLoteUseCase } from './use-cases/classificar-em-lote.use-case';

@NestModule({
  imports: [
    AuditLogsModule,
    ClassesModule,
    DocumentsModule,
    DossiesModule,
    UserDepartmentsModule,
    UserPermissionsModule,
  ],
  controllers: [ClassificarDocumentosController],
  providers: [ClassificarDocumentosService, ClassificarEmLoteUseCase, RolesGuard, PermissionsGuard],
})
export class ClassificarDocumentosModule {}
