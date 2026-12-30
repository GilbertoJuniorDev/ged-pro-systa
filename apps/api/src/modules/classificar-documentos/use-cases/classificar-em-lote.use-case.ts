import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Document, DocumentAccessDepartment, Dossie } from '@ged/database';
import { exigirDestinos } from '../../acesso/departamento-de-destino';

export interface DossieAClassificar {
  readonly id: string;
  readonly classeId: string;
  // Versão vigente da Classe, fixada nos documentos do Dossiê.
  readonly temporalidadeId: string | null;
}

export interface DocumentoAClassificar {
  readonly id: string;
  readonly classeId: string;
  readonly temporalidadeId: string | null;
  // Só para Documento ainda sem departamento.
  readonly departamentoId?: string;
}

export interface PlanoDeClassificacao {
  readonly dossies: readonly DossieAClassificar[];
  readonly documentos: readonly DocumentoAClassificar[];
}

export interface LoteClassificado {
  readonly dossies: Dossie[];
  readonly documentos: Document[];
}

/**
 * Grava a classificação em lote, já validada, numa única transação: ou o lote inteiro
 * recebe a Classe, ou nada muda.
 */
@Injectable()
export class ClassificarEmLoteUseCase {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  execute(plano: PlanoDeClassificacao): Promise<LoteClassificado> {
    return this.dataSource.transaction(async (manager) => {
      await exigirDestinos(manager, plano.documentos.flatMap(({ departamentoId }) => departamentoId ?? []));
      for (const { id, classeId, temporalidadeId } of plano.dossies) {
        // A versão do próprio Dossiê só é fixada no encerramento.
        await manager.update(Dossie, id, { classeId, temporalidadeId: null });
        // Documento em Dossiê não tem Classe própria; recebe a versão aplicada.
        await manager.update(Document, { dossieId: id }, { classeId: null, temporalidadeId });
      }
      for (const { id, classeId, temporalidadeId, departamentoId } of plano.documentos) {
        await manager.update(Document, id, {
          classeId,
          temporalidadeId,
          ...(departamentoId !== undefined ? { departamentoId } : {}),
        });
        if (departamentoId !== undefined) {
          // Agora é o dono: deixa de ser um dos adicionais.
          await manager.delete(DocumentAccessDepartment, { documentId: id, departamentoId });
        }
      }
      const dossies: Dossie[] = [];
      for (const { id } of plano.dossies) {
        dossies.push(await manager.findOneOrFail(Dossie, { where: { id } }));
      }
      const documentos: Document[] = [];
      for (const { id } of plano.documentos) {
        documentos.push(await manager.findOneOrFail(Document, { where: { id } }));
      }
      return { dossies, documentos };
    });
  }
}
