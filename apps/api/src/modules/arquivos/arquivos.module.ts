import { Module as NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Arquivo, ArquivoDepartment, Department, Document, Dossie, User } from '@ged/database';
import { ArquivosRepository } from './arquivos.repository';
import { ArquivosService, ARQUIVO_REPOSITORY } from './arquivos.service';
import { ArquivosController } from './arquivos.controller';
import { CreateArquivoUseCase } from './use-cases/create-arquivo.use-case';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { UserDepartmentsModule } from '../user-departments/user-departments.module';
import { UserPermissionsModule } from '../user-permissions/user-permissions.module';
import { NivelAcessoModule } from '../nivel-acesso/nivel-acesso.module';
import { ClassesModule } from '../classes/classes.module';
import { EnderecamentoModule } from '../enderecamento/enderecamento.module';

@NestModule({
  imports: [
    TypeOrmModule.forFeature([Arquivo, ArquivoDepartment, Department, Dossie, Document, User]),
    AuditLogsModule,
    UserDepartmentsModule,
    UserPermissionsModule,
    NivelAcessoModule,
    ClassesModule,
    EnderecamentoModule,
  ],
  controllers: [ArquivosController],
  providers: [
    { provide: ARQUIVO_REPOSITORY, useClass: ArquivosRepository },
    ArquivosService,
    CreateArquivoUseCase,
    RolesGuard,
    PermissionsGuard,
  ],
  exports: [ArquivosService, ARQUIVO_REPOSITORY],
})
export class ArquivosModule {}
