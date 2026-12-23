import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SystemController } from './system.controller';
import { SystemService, REDIS_CLIENT } from './system.service';
import { createRedisPinger, type RedisPinger } from './redis-ping';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [SystemController],
  providers: [
    SystemService,
    RolesGuard,
    {
      provide: REDIS_CLIENT,
      useFactory: (configService: ConfigService): RedisPinger =>
        createRedisPinger(configService.get<string>('REDIS_URL', 'redis://localhost:6379')),
      inject: [ConfigService],
    },
  ],
})
export class SystemModule {}
