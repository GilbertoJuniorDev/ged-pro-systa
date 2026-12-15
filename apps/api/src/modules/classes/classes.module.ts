import { Module as NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Classe, ClasseDepartment, Department, Temporalidade } from '@ged/database';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { UserPermissionsModule } from '../user-permissions/user-permissions.module';
import { UserDepartmentsModule } from '../user-departments/user-departments.module';
import { ClassesController } from './classes.controller';
import { ClassesRepository } from './classes.repository';
import { ClassesService, CLASSE_REPOSITORY, TEMPORALIDADE_REPOSITORY } from './classes.service';
import { TemporalidadesRepository } from './temporalidades.repository';
import { TemporalidadesService } from './temporalidades.service';

@NestModule({
  imports: [
    TypeOrmModule.forFeature([Classe, ClasseDepartment, Temporalidade, Department]),
    AuditLogsModule,
    UserPermissionsModule,
    UserDepartmentsModule,
  ],
  controllers: [ClassesController],
  providers: [
    { provide: CLASSE_REPOSITORY, useClass: ClassesRepository },
    { provide: TEMPORALIDADE_REPOSITORY, useClass: TemporalidadesRepository },
    ClassesService,
    TemporalidadesService,
    RolesGuard,
    PermissionsGuard,
  ],
  exports: [ClassesService, TemporalidadesService],
})
export class ClassesModule {}
