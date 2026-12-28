import { Module as NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Document, TipoDocumental } from '@ged/database';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { TiposDocumentaisController } from './tipos-documentais.controller';
import { TiposDocumentaisRepository } from './tipos-documentais.repository';
import { TiposDocumentaisService, TIPO_DOCUMENTAL_REPOSITORY } from './tipos-documentais.service';

@NestModule({
  imports: [TypeOrmModule.forFeature([TipoDocumental, Document]), AuditLogsModule],
  controllers: [TiposDocumentaisController],
  providers: [
    { provide: TIPO_DOCUMENTAL_REPOSITORY, useClass: TiposDocumentaisRepository },
    TiposDocumentaisService,
  ],
  exports: [TiposDocumentaisService],
})
export class TiposDocumentaisModule {}
