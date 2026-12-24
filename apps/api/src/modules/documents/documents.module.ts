import { Module as NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Department,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Dossie,
} from '@ged/database';
import { DocumentsRepository } from './documents.repository';
import { DocumentsService, DOCUMENT_REPOSITORY } from './documents.service';
import { DocumentsController } from './documents.controller';
import { UploadDocumentUseCase } from './use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from './use-cases/apply-document-confidentiality.use-case';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { StorageModule } from '../storage/storage.module';
import { UserDepartmentsModule } from '../user-departments/user-departments.module';
import { UserPermissionsModule } from '../user-permissions/user-permissions.module';
import { ClassesModule } from '../classes/classes.module';
import { TiposDocumentaisModule } from '../tipos-documentais/tipos-documentais.module';
import { PROTOCOLO_REPOSITORY, ProtocoloRepository } from './protocolo/protocolo.repository';
import {
  HASH_CONTEUDO_REPOSITORY,
  HashConteudoBackfillService,
  HashConteudoRepository,
} from './protocolo/hash-conteudo-backfill.service';

import { LixeiraPurgaService } from './lixeira/lixeira-purga.service';

@NestModule({
  imports: [
    TypeOrmModule.forFeature([
      Document,
      Department,
      Dossie,
      DocumentAccessDepartment,
      DocumentAccessUser,
    ]),
    AuditLogsModule,
    StorageModule,
    UserDepartmentsModule,
    UserPermissionsModule,
    ClassesModule,
    TiposDocumentaisModule,
  ],
  controllers: [DocumentsController],
  providers: [
    { provide: DOCUMENT_REPOSITORY, useClass: DocumentsRepository },
    DocumentsService,
    UploadDocumentUseCase,
    { provide: PROTOCOLO_REPOSITORY, useClass: ProtocoloRepository },
    { provide: HASH_CONTEUDO_REPOSITORY, useClass: HashConteudoRepository },
    HashConteudoBackfillService,
    LixeiraPurgaService,
    ApplyDocumentConfidentialityUseCase,
    RolesGuard,
    PermissionsGuard,
  ],
  exports: [DocumentsService],
})
export class DocumentsModule {}
