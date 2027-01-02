import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Not } from 'typeorm';
import { ListagemDocumento } from '@ged/database';
import { STORAGE_SERVICE, type IStorageService } from '../../storage/interfaces/storage.interface';

const POR_VEZ = 100;
/** Tantas falhas seguidas são o Storage fora do ar, e não um Conteúdo: espera a próxima hora. */
const FALHAS_SEGUIDAS = 5;

/**
 * Apaga do Storage o Conteúdo dos Documentos eliminados (ADR 0007). A linha já saiu do banco quando isto
 * roda; o que o Storage não apagar fica anotado, e a rotina tenta de novo de hora em hora.
 */
@Injectable()
export class ConteudosEliminadosService {
  private readonly logger = new Logger(ConteudosEliminadosService.name);
  private emCurso: Promise<void> | null = null;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(STORAGE_SERVICE) private readonly storage: IStorageService,
  ) {}

  /** Nunca rejeita. Chamada durante outra passada, espera por ela, que pega também o que surgir no meio. */
  @Cron(CronExpression.EVERY_HOUR, { name: 'conteudos-eliminados' })
  apagarPendentes(): Promise<void> {
    this.emCurso ??= this.passada()
      .catch((erro: unknown) => this.logger.error(`Falha ao apagar os Conteúdos eliminados: ${mensagemDe(erro)}`))
      .finally(() => {
        this.emCurso = null;
      });
    return this.emCurso;
  }

  private async passada(): Promise<void> {
    const { manager } = this.dataSource;
    const falharam: string[] = [];
    let seguidas = 0;
    for (;;) {
      const pendentes = await manager.find(ListagemDocumento, {
        where: { id: Not(In(falharam)), eliminadoEm: Not(IsNull()), conteudoApagadoEm: IsNull() },
        order: { falhasNoStorage: 'ASC', eliminadoEm: 'ASC' },
        take: POR_VEZ,
      });
      if (pendentes.length === 0) return;
      for (const pendente of pendentes) {
        if (await this.apagar(pendente)) {
          seguidas = 0;
          continue;
        }
        falharam.push(pendente.id);
        seguidas += 1;
        if (seguidas === FALHAS_SEGUIDAS) return;
      }
    }
  }

  private async apagar({ id, documentId, arquivoChave, falhasNoStorage }: ListagemDocumento): Promise<boolean> {
    const { manager } = this.dataSource;
    try {
      await this.storage.delete(arquivoChave);
    } catch (erro) {
      const ultimaFalha = mensagemDe(erro).slice(0, 500);
      await manager.update(ListagemDocumento, id, { falhasNoStorage: falhasNoStorage + 1, ultimaFalha });
      this.logger.warn(`O Conteúdo do Documento eliminado ${documentId} segue no Storage: ${ultimaFalha}`);
      return false;
    }
    await manager.update(ListagemDocumento, id, { conteudoApagadoEm: new Date() });
    return true;
  }
}

const mensagemDe = (erro: unknown): string => (erro instanceof Error ? erro.message : String(erro));
