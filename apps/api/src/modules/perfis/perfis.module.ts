import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Perfil } from '@ged/database';
import { DarPerfisService } from './concessao/dar-perfis.service';
import { MudancaDeContasService } from './concessao/mudanca-de-contas.service';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { EditarPerfisService } from './edicao/editar-perfis.service';
import { PerfisController } from './perfis.controller';
import { PerfisRepository } from './perfis.repository';
import { PerfisService, PERFIL_REPOSITORY } from './perfis.service';

@Module({
  imports: [TypeOrmModule.forFeature([Perfil]), AuditLogsModule],
  controllers: [PerfisController],
  providers: [
    { provide: PERFIL_REPOSITORY, useClass: PerfisRepository },
    PerfisService,
    DarPerfisService,
    EditarPerfisService,
    MudancaDeContasService,
  ],
  exports: [DarPerfisService, MudancaDeContasService],
})
export class PerfisModule {}
