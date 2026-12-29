import { Module as NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Arquivo, Department, Document, Dossie, User } from '@ged/database';
import { DashboardRepository } from './dashboard.repository';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { DASHBOARD_REPOSITORY } from './interfaces/dashboard-repository.interface';
import { SubscriptionModule } from '../subscription/subscription.module';
import { AcessoModule } from '../acesso/acesso.module';
import { UserDepartmentsModule } from '../user-departments/user-departments.module';

@NestModule({
  imports: [
    TypeOrmModule.forFeature([Document, Arquivo, Department, User, Dossie]),
    SubscriptionModule,
    UserDepartmentsModule,
    AcessoModule,
  ],
  controllers: [DashboardController],
  providers: [
    { provide: DASHBOARD_REPOSITORY, useClass: DashboardRepository },
    DashboardService,
  ],
})
export class DashboardModule {}
