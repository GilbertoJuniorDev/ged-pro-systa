import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { STORAGE_SERVICE } from './interfaces/storage.interface';
import { S3StorageService } from './s3-storage.service';
import { StorageModule } from './storage.module';

describe('StorageModule', () => {
  it('should provide the S3 adapter when S3_BUCKET and S3_REGION are set', async () => {
    const config = () => ({ S3_BUCKET: 'ged-conteudos', S3_REGION: 'us-east-1' });
    const modulo = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [config] }),
        StorageModule,
      ],
    }).compile();

    expect(modulo.get(STORAGE_SERVICE)).toBeInstanceOf(S3StorageService);
  });
});
