import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Document, DOCUMENT_FASE, DocumentAccessDepartment, Dossie, DOSSIE_STATUS } from '@ged/database';
import { exigirDestinos } from '../../acesso/departamento-de-destino';

export interface DossieAClassificar {
  readonly id: string;
  /** Onde ele estava quando o lote foi conferido. */
  readonly departamentoId: string;
  readonly classeId: string;
  // Versão vigente da Classe, fixada nos documentos do Dossiê.
  readonly temporalidadeId: string | null;
}

export interface DocumentoAClassificar {
  readonly id: string;
  /** Onde ele estava quando o lote foi conferido. */
  readonly departamentoId: string | null;
  readonly classeId: string;
  readonly temporalidadeId: string | null;
  /** Só para Documento ainda sem departamento. */
  readonly recebeDepartamentoId?: string;
}

export interface PlanoDeClassificacao {
  readonly dossies: readonly DossieAClassificar[];
  readonly documentos: readonly DocumentoAClassificar[];
}

export interface LoteClassificado {
  readonly dossies: Dossie[];
  readonly documentos: Document[];
  /** Os que saíram da fila, ou mudaram de departamento, depois de conferidos. */
  readonly sairamDaFila: ReadonlySet<string>;
}

/**
 * Grava a classificação em lote, já validada, numa única transação. Cada item é relido e travado
 * antes de gravar: o que outra pessoa mudou depois da conferência fica de fora, como ela o deixou.
 */
@Injectable()
export class ClassificarEmLoteUseCase {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  execute(plano: PlanoDeClassificacao): Promise<LoteClassificado> {
    return this.dataSource.transaction(async (manager) => {
      await exigirDestinos(manager, plano.documentos.flatMap(({ recebeDepartamentoId }) => recebeDepartamentoId ?? []));
      const sairamDaFila = new Set<string>();
      const dossies: Dossie[] = [];
      for (const { id, departamentoId, classeId, temporalidadeId } of porId(plano.dossies)) {
        const lido = await manager.findOne(Dossie, { where: { id }, lock: TRAVA });
        if (lido?.classeId !== null || lido.status !== DOSSIE_STATUS.ABERTO || lido.departamentoId !== departamentoId) {
          sairamDaFila.add(id);
          continue;
        }
        // A versão do próprio Dossiê só é fixada no encerramento.
        await manager.update(Dossie, id, { classeId, temporalidadeId: null });
        // Documento em Dossiê não tem Classe própria; recebe a versão aplicada.
        await manager.update(Document, { dossieId: id }, { classeId: null, temporalidadeId });
        dossies.push(await manager.findOneOrFail(Dossie, { where: { id } }));
      }
      const documentos: Document[] = [];
      for (const { id, departamentoId, classeId, temporalidadeId, recebeDepartamentoId } of porId(plano.documentos)) {
        const lido = await manager.findOne(Document, { where: { id }, lock: TRAVA });
        if (!lido || !estaNaFila(lido) || lido.departamentoId !== departamentoId) {
          sairamDaFila.add(id);
          continue;
        }
        await manager.update(Document, id, {
          classeId,
          temporalidadeId,
          ...(recebeDepartamentoId !== undefined ? { departamentoId: recebeDepartamentoId } : {}),
        });
        if (recebeDepartamentoId !== undefined) {
          // Agora é o dono: deixa de ser um dos adicionais.
          await manager.delete(DocumentAccessDepartment, { documentId: id, departamentoId: recebeDepartamentoId });
        }
        documentos.push(await manager.findOneOrFail(Document, { where: { id } }));
      }
      return { dossies, documentos, sairamDaFila };
    });
  }
}

const TRAVA = { mode: 'for_no_key_update' } as const;

/** Sempre na mesma ordem: dois lotes com os mesmos itens esperam um pelo outro, em vez de se travarem. */
const porId = <T extends { readonly id: string }>(itens: readonly T[]): T[] =>
  [...itens].sort((a, b) => a.id.localeCompare(b.id));

const estaNaFila = ({ classeId, dossieId, excluidoEm, fase }: Document): boolean =>
  classeId === null && dossieId === null && !excluidoEm && fase === DOCUMENT_FASE.CORRENTE;
