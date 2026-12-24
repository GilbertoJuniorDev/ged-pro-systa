import { Module as NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Arquivo, Enderecamento } from '@ged/database';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { UserPermissionsModule } from '../user-permissions/user-permissions.module';
import { EnderecamentoController } from './enderecamento.controller';
import { EnderecamentoRepository } from './enderecamento.repository';
import { EnderecamentoService, ENDERECAMENTO_REPOSITORY } from './enderecamento.service';

@NestModule({
  imports: [
    TypeOrmModule.forFeature([Enderecamento, Arquivo]),
    AuditLogsModule,
    UserPermissionsModule,
  ],
  controllers: [EnderecamentoController],
  providers: [
    { provide: ENDERECAMENTO_REPOSITORY, useClass: EnderecamentoRepository },
    EnderecamentoService,
    RolesGuard,
    PermissionsGuard,
  ],
  exports: [EnderecamentoService],
})
export class EnderecamentoModule {}
