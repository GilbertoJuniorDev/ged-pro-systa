import { Module as NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Arquivo, ArquivoDepartment, Department, Document, Dossie, User } from '@ged/database';
import { ArquivosRepository } from './arquivos.repository';
import { ArquivosService, ARQUIVO_REPOSITORY } from './arquivos.service';
import { ArquivosController } from './arquivos.controller';
import { AtualizarArquivoUseCase } from './use-cases/atualizar-arquivo.use-case';
import { CreateArquivoUseCase } from './use-cases/create-arquivo.use-case';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { AcessoModule } from '../acesso/acesso.module';
import { NivelAcessoModule } from '../nivel-acesso/nivel-acesso.module';
import { ClassesModule } from '../classes/classes.module';
import { EnderecamentoModule } from '../enderecamento/enderecamento.module';

@NestModule({
  imports: [
    TypeOrmModule.forFeature([Arquivo, ArquivoDepartment, Department, Dossie, Document, User]),
    AuditLogsModule,
    AcessoModule,
    NivelAcessoModule,
    ClassesModule,
    EnderecamentoModule,
  ],
  controllers: [ArquivosController],
  providers: [
    { provide: ARQUIVO_REPOSITORY, useClass: ArquivosRepository },
    ArquivosService,
    CreateArquivoUseCase,
    AtualizarArquivoUseCase,
  ],
  exports: [ArquivosService, ARQUIVO_REPOSITORY],
})
export class ArquivosModule {}
