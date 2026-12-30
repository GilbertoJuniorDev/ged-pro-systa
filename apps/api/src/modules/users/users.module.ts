import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@ged/database';
import { UsersRepository } from './users.repository';
import { UsersService, USER_REPOSITORY } from './users.service';
import { UsersController } from './users.controller';
import { CreateUserWithProfileUseCase } from './use-cases/create-user-with-profile.use-case';
import { UpdateUserUseCase } from './use-cases/update-user.use-case';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { ConvitesModule } from '../convites/convites.module';
import { PerfisModule } from '../perfis/perfis.module';
import { UserDepartmentsModule } from '../user-departments/user-departments.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    AuditLogsModule,
    ConvitesModule,
    PerfisModule,
    UserDepartmentsModule,
  ],
  controllers: [UsersController],
  providers: [
    {
      provide: USER_REPOSITORY,
      useClass: UsersRepository,
    },
    UsersService,
    CreateUserWithProfileUseCase,
    UpdateUserUseCase,
  ],
  exports: [UsersService],
})
export class UsersModule {}
