import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '@ged/database';
import { AuditLogsRepository } from './audit-logs.repository';
import { AuditLogsService } from './audit-logs.service';
import { AuditLogsController } from './audit-logs.controller';
import { AcessoModule } from '../acesso/acesso.module';
import { SigilososNaAuditoria } from './sigilosos-na-auditoria';

@Module({
  imports: [TypeOrmModule.forFeature([AuditLog]), AcessoModule],
  controllers: [AuditLogsController],
  providers: [AuditLogsRepository, AuditLogsService, SigilososNaAuditoria],
  exports: [AuditLogsService],
})
export class AuditLogsModule {}
