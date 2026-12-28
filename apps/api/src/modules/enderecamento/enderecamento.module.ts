import { Module as NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Arquivo, Enderecamento } from '@ged/database';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { EnderecamentoController } from './enderecamento.controller';
import { EnderecamentoRepository } from './enderecamento.repository';
import { EnderecamentoService, ENDERECAMENTO_REPOSITORY } from './enderecamento.service';

@NestModule({
  imports: [
    TypeOrmModule.forFeature([Enderecamento, Arquivo]),
    AuditLogsModule,
  ],
  controllers: [EnderecamentoController],
  providers: [
    { provide: ENDERECAMENTO_REPOSITORY, useClass: EnderecamentoRepository },
    EnderecamentoService,
  ],
  exports: [EnderecamentoService],
})
export class EnderecamentoModule {}
