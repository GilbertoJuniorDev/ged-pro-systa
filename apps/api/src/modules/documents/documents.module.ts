import { Module as NestModule } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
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
import { OpcoesDeAcessoController } from './opcoes-de-acesso.controller';
import { OpcoesDeAcessoService } from './opcoes-de-acesso.service';
import { DocumentsController } from './documents.controller';
import { UploadDocumentUseCase } from './use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from './use-cases/apply-document-confidentiality.use-case';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { limiteDaConfiguracao } from '../../common/upload/upload-com-limite';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { StorageModule } from '../storage/storage.module';
import { UserDepartmentsModule } from '../user-departments/user-departments.module';
import { AcessoModule } from '../acesso/acesso.module';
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
    MulterModule.registerAsync(limiteDaConfiguracao('STORAGE_MAX_FILE_SIZE')),
    AuditLogsModule,
    StorageModule,
    UserDepartmentsModule,
    AcessoModule,
    ClassesModule,
    TiposDocumentaisModule,
  ],
  // Antes de DocumentsController, para não cair em `:id`.
  controllers: [OpcoesDeAcessoController, DocumentsController],
  providers: [
    { provide: DOCUMENT_REPOSITORY, useClass: DocumentsRepository },
    DocumentsService,
    OpcoesDeAcessoService,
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
