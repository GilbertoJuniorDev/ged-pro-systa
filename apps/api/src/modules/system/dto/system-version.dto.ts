import { ApiProperty } from '@nestjs/swagger';
import { PRODUCT_NAME } from '@ged/types';

export class DependencyDto {
  @ApiProperty({ example: '@nestjs/core' })
  readonly name: string;

  @ApiProperty({ example: '11.0.0' })
  readonly version: string;

  @ApiProperty({ example: 'MIT' })
  readonly license: string;

  constructor(data: DependencyDto) {
    this.name = data.name;
    this.version = data.version;
    this.license = data.license;
  }
}

/** O que qualquer usuário recebe. Detalhe de serviço ou ambiente vai só em `AdminSystemVersionDto`. */
export class SystemVersionDto {
  @ApiProperty({ example: PRODUCT_NAME })
  readonly appName: string;

  @ApiProperty({ example: '0.0.1' })
  readonly version: string;

  constructor(data: SystemVersionDto) {
    this.appName = data.appName;
    this.version = data.version;
  }
}

/** Detalhes técnicos, só para o Super Admin. */
export class AdminSystemVersionDto extends SystemVersionDto {
  @ApiProperty({ example: 'production' })
  readonly environment: string;

  @ApiProperty({ example: '2026-05-21T00:00:00.000Z', description: 'Quando a API foi iniciada' })
  readonly startedAt: string;

  @ApiProperty({ example: 'v22.0.0' })
  readonly nodeVersion: string;

  @ApiProperty({ example: 'PostgreSQL 17.0' })
  readonly dbVersion: string;

  @ApiProperty({ example: 'online', enum: ['online', 'offline'] })
  readonly dbStatus: 'online' | 'offline';

  @ApiProperty({ example: 'online', enum: ['online', 'offline'] })
  readonly redisStatus: 'online' | 'offline';

  @ApiProperty({ type: [DependencyDto] })
  readonly dependencies: readonly DependencyDto[];

  constructor(data: AdminSystemVersionDto) {
    super(data);
    this.environment = data.environment;
    this.startedAt = data.startedAt;
    this.nodeVersion = data.nodeVersion;
    this.dbVersion = data.dbVersion;
    this.dbStatus = data.dbStatus;
    this.redisStatus = data.redisStatus;
    this.dependencies = data.dependencies;
  }
}
