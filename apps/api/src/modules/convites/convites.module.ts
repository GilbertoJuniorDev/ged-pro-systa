import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@ged/database';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { MailModule } from '../mail/mail.module';
import { ConvitesController } from './convites.controller';
import { ConvitesService } from './convites.service';

@Module({
  imports: [TypeOrmModule.forFeature([User]), AuditLogsModule, MailModule],
  controllers: [ConvitesController],
  providers: [ConvitesService],
  exports: [ConvitesService],
})
export class ConvitesModule {}
