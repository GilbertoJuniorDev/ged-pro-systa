import { Module as NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Department } from '@ged/database';
import { DepartmentsRepository } from './departments.repository';
import { DepartmentsService, DEPARTMENT_REPOSITORY } from './departments.service';
import { DepartmentsController } from './departments.controller';
import { AtualizarDepartamentoUseCase } from './use-cases/atualizar-departamento.use-case';
import { RemoverDepartamentoUseCase } from './use-cases/remover-departamento.use-case';
import { AcessoModule } from '../acesso/acesso.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';

@NestModule({
  imports: [TypeOrmModule.forFeature([Department]), AuditLogsModule, AcessoModule],
  controllers: [DepartmentsController],
  providers: [
    { provide: DEPARTMENT_REPOSITORY, useClass: DepartmentsRepository },
    DepartmentsService,
    AtualizarDepartamentoUseCase,
    RemoverDepartamentoUseCase,
  ],
  exports: [DepartmentsService],
})
export class DepartmentsModule {}
