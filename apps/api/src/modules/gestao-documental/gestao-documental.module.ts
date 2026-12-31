import { Module } from '@nestjs/common';
import { AcessoModule } from '../acesso/acesso.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { DocumentsModule } from '../documents/documents.module';
import { AvaliacaoController } from './avaliacao/avaliacao.controller';
import { AvaliacaoService } from './avaliacao/avaliacao.service';
import { ITENS_DA_GESTAO_REPOSITORY, ItensDaGestaoRepository } from './itens/itens-da-gestao.repository';
import { ItensDaGestaoService } from './itens/itens-da-gestao.service';

/** Avaliação, Transferência e Recolhimento em lote e Eliminação (docs/specs/gestao-documental.md). */
@Module({
  imports: [AcessoModule, AuditLogsModule, DocumentsModule],
  controllers: [AvaliacaoController],
  providers: [
    { provide: ITENS_DA_GESTAO_REPOSITORY, useClass: ItensDaGestaoRepository },
    ItensDaGestaoService,
    AvaliacaoService,
  ],
})
export class GestaoDocumentalModule {}
