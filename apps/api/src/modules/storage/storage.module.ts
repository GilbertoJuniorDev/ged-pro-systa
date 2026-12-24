import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { STORAGE_SERVICE } from './interfaces/storage.interface';
import { S3StorageService } from './s3-storage.service';

@Module({
  providers: [
    {
      provide: STORAGE_SERVICE,
      // Factory porque os limites de espera são um parâmetro com padrão, e não um provider
      useFactory: (configService: ConfigService) => new S3StorageService(configService),
      inject: [ConfigService],
    },
  ],
  exports: [STORAGE_SERVICE],
})
export class StorageModule {}
