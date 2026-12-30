import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Document, NivelAcesso } from '@ged/database';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { STORAGE_SERVICE } from '../../storage/interfaces/storage.interface';
import type { IStorageService } from '../../storage/interfaces/storage.interface';
import { DOCUMENT_REPOSITORY } from '../interfaces/document-repository.interface';
import type { IDocumentRepository } from '../interfaces/document-repository.interface';
import { limiteDePurga } from './lixeira';

function mensagemDe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Rotina diária: apaga de vez os Documentos com mais de 30 dias na Lixeira — a linha e o
// Conteúdo no Storage. O versioning do S3 (ADR 0001) segue como rede de segurança
// operacional, não como extensão da Lixeira.
@Injectable()
export class LixeiraPurgaService {
  private readonly logger = new Logger(LixeiraPurgaService.name);

  constructor(
    @Inject(DOCUMENT_REPOSITORY)
    private readonly documentRepository: IDocumentRepository,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'purga-lixeira' })
  async executar(): Promise<void> {
    const purgados = await this.purgar(new Date());
    if (purgados > 0) {
      this.logger.log(`Purga da Lixeira: ${purgados} documento(s) apagado(s) definitivamente`);
    }
  }

  // Devolve quantos Documentos foram apagados. A falha em um não impede os demais.
  async purgar(agora: Date): Promise<number> {
    const limite = limiteDePurga(agora);
    const expirados = await this.documentRepository.findExpiradosNaLixeira(limite);
    let apagados = 0;
    for (const document of expirados) {
      const nivelAcesso = await this.apagarLinha(document, limite);
      if (nivelAcesso !== null) {
        apagados += 1;
        // A linha sai primeiro: linha apontando para Conteúdo inexistente seria um bug real;
        // Conteúdo órfão no Storage só ocupa espaço (e é avisado no log).
        await this.apagarConteudo(document);
        await this.auditar(document, nivelAcesso);
      }
    }
    return apagados;
  }

  // O Nível de acesso no instante da exclusão. `null` = segue no banco: saiu da Lixeira depois da
  // leitura, ou o banco falhou.
  private async apagarLinha(document: Document, limite: Date): Promise<NivelAcesso | null> {
    try {
      return await this.documentRepository.apagarSeExpirado(document.id, limite);
    } catch (error) {
      this.logger.error(`Falha ao purgar o Documento ${document.id}: ${mensagemDe(error)}`);
      return null;
    }
  }

  private async apagarConteudo(document: Document): Promise<void> {
    try {
      await this.storageService.delete(document.arquivoChave);
    } catch (error) {
      this.logger.warn(
        `Falha ao remover o Conteúdo ${document.arquivoChave} do storage: ${mensagemDe(error)}`,
      );
    }
  }

  private async auditar(document: Document, nivelAcesso: NivelAcesso): Promise<void> {
    try {
      await this.auditLogsService.log({
        usuarioId: null,
        acao: 'PURGAR_DOCUMENTO',
        entidade: 'Document',
        entidadeId: document.id,
        nivelAcesso,
        dadosAnteriores: {
          nome: document.nome,
          numeroProtocolo: document.numeroProtocolo,
          arquivoChave: document.arquivoChave,
          excluidoEm: document.excluidoEm,
          motivoExclusao: document.motivoExclusao,
          excluidoPor: document.excluidoPor,
        },
        dadosNovos: null,
      });
    } catch (error) {
      this.logger.error(
        `Documento ${document.id} purgado sem registro na Auditoria: ${mensagemDe(error)}`,
      );
    }
  }
}
