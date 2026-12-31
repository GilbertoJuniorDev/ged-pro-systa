import { Module } from '@nestjs/common';
import { AcessoModule } from '../acesso/acesso.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { CompanyModule } from '../company/company.module';
import { DocumentsModule } from '../documents/documents.module';
import { AtosController } from './atos/atos.controller';
import { AtosService } from './atos/atos.service';
import { AvaliacaoController } from './avaliacao/avaliacao.controller';
import { AvaliacaoService } from './avaliacao/avaliacao.service';
import { EliminacaoController } from './eliminacao/eliminacao.controller';
import { EliminacaoService } from './eliminacao/eliminacao.service';
import { ITENS_DA_GESTAO_REPOSITORY, ItensDaGestaoRepository } from './itens/itens-da-gestao.repository';
import { ItensDaGestaoService } from './itens/itens-da-gestao.service';
import { NumeracaoRepository } from './numeracao.repository';

/** Avaliação, Transferência e Recolhimento em lote e Eliminação (docs/specs/gestao-documental.md). */
@Module({
  imports: [AcessoModule, AuditLogsModule, CompanyModule, DocumentsModule],
  controllers: [AvaliacaoController, AtosController, EliminacaoController],
  providers: [
    { provide: ITENS_DA_GESTAO_REPOSITORY, useClass: ItensDaGestaoRepository },
    ItensDaGestaoService,
    NumeracaoRepository,
    AvaliacaoService,
    AtosService,
    EliminacaoService,
  ],
})
export class GestaoDocumentalModule {}
