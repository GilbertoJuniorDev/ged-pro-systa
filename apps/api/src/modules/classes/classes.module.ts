import { Module as NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Classe, ClasseDepartment, Department, Temporalidade } from '@ged/database';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { ClassesController } from './classes.controller';
import { ClassesRepository } from './classes.repository';
import { ClassesService, CLASSE_REPOSITORY, TEMPORALIDADE_REPOSITORY } from './classes.service';
import { TemporalidadesRepository } from './temporalidades.repository';
import { TemporalidadesService } from './temporalidades.service';

@NestModule({
  imports: [
    TypeOrmModule.forFeature([Classe, ClasseDepartment, Temporalidade, Department]),
    AuditLogsModule,
  ],
  controllers: [ClassesController],
  providers: [
    { provide: CLASSE_REPOSITORY, useClass: ClassesRepository },
    { provide: TEMPORALIDADE_REPOSITORY, useClass: TemporalidadesRepository },
    ClassesService,
    TemporalidadesService,
  ],
  exports: [ClassesService, TemporalidadesService],
})
export class ClassesModule {}
