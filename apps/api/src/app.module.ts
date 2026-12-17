import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validate } from './config/env.validation';
import { DatabaseModule } from './database/database.module';
import { MongoDatabaseModule } from './database/mongo-database.module';
import { UsersModule } from './modules/users/users.module';
import { AuthModule } from './modules/auth/auth.module';
import { ModulesModule } from './modules/modules/modules.module';
import { DepartmentsModule } from './modules/departments/departments.module';
import { PermissionsModule } from './modules/permissions/permissions.module';
import { UserPermissionsModule } from './modules/user-permissions/user-permissions.module';
import { PhysicalPersonModule } from './modules/physical-person/physical-person.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { ErrorLogsModule } from './modules/error-logs/error-logs.module';
import { CompanyModule } from './modules/company/company.module';
import { SubscriptionModule } from './modules/subscription/subscription.module';
import { SystemModule } from './modules/system/system.module';
import { SystemSettingsModule } from './modules/system-settings/system-settings.module';
import { AppearanceModule } from './modules/appearance/appearance.module';
import { StorageModule } from './modules/storage/storage.module';
import { DocumentSeriesModule } from './modules/document-series/document-series.module';
import { ClassesModule } from './modules/classes/classes.module';
import { TiposDocumentaisModule } from './modules/tipos-documentais/tipos-documentais.module';
import { DossiesModule } from './modules/dossies/dossies.module';
import { ClassificarDocumentosModule } from './modules/classificar-documentos/classificar-documentos.module';
import { ArquivosModule } from './modules/arquivos/arquivos.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { PublicModule } from './modules/public/public.module';
import { ModoUsoModule } from './modules/modo-uso/modo-uso.module';
import { ModoUsoGuard } from './modules/modo-uso/modo-uso.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate,
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const ttl = Number(config.get('THROTTLE_TTL'));
        const limit = Number(config.get('THROTTLE_LIMIT'));
        return [
          {
            ttl: Number.isFinite(ttl) && ttl > 0 ? ttl : 60_000,
            limit: Number.isFinite(limit) && limit > 0 ? limit : 100,
          },
        ];
      },
    }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    MongoDatabaseModule,
    UsersModule,
    AuthModule,
    ModulesModule,
    DepartmentsModule,
    PermissionsModule,
    UserPermissionsModule,
    PhysicalPersonModule,
    AuditLogsModule,
    ErrorLogsModule,
    CompanyModule,
    ModoUsoModule,
    SubscriptionModule,
    SystemModule,
    SystemSettingsModule,
    AppearanceModule,
    StorageModule,
    DocumentSeriesModule,
    ClassesModule,
    TiposDocumentaisModule,
    ArquivosModule,
    DossiesModule,
    ClassificarDocumentosModule,
    DocumentsModule,
    DashboardModule,
    PublicModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    // Depois do JwtAuthGuard: recusa rotas @SomenteGed() no modo RED.
    {
      provide: APP_GUARD,
      useClass: ModoUsoGuard,
    },
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    PermissionsGuard,
  ],
})
export class AppModule {}


