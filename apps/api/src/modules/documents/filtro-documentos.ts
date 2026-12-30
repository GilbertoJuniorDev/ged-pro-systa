import type { SelectQueryBuilder } from 'typeorm';
import type { Document } from '@ged/database';
import { documentosVisiveisSql } from '../acesso/acesso-ao-documento';
import { aptoTransferenciaSqlFragment, cicloDeVidaSqlParams } from './ciclo-de-vida-sql';
import { validadeSqlFragment, validadeSqlParams } from './validade';
import type { ConsultaDeDocumentos } from './interfaces/document-repository.interface';

/**
 * Em que departamentos cada Documento é listado: o dono e aqueles com que foi compartilhado, uma vez em cada.
 * Diz só onde ele aparece; quem o vê ali é `documentosVisiveisSql`. Serve para agrupar por departamento; o
 * filtro de um só, em `aplicarFiltroDeDocumentos`, diz o mesmo sem ler `documents` outra vez.
 */
export const DEPARTAMENTOS_DO_DOCUMENTO_SQL = `(
  SELECT id AS document_id, departamento_id FROM documents WHERE departamento_id IS NOT NULL
  UNION
  SELECT document_id, departamento_id FROM document_access_departments
)`;

// O que está pendente numa fila da Gestão documental é só do departamento dono, para não ficar pendente em dois.
const soDoDono = (filter: ConsultaDeDocumentos): boolean =>
  [filter.soDoDono, filter.lixeira, filter.exclusaoPendente, filter.semClasse, filter.aptoTransferencia].some(Boolean);

// Único predicado da lista, do total, dos indicadores e do Dashboard: filtro novo entra aqui e
// vale em todos. Requer os alias `document` e `dossie`.
export function aplicarFiltroDeDocumentos(
  qb: SelectQueryBuilder<Document>,
  filter: ConsultaDeDocumentos,
): void {
  qb.andWhere(
    filter.lixeira ? 'document.excluido_em IS NOT NULL' : 'document.excluido_em IS NULL',
  );
  if (filter.exclusaoPendente) {
    qb.andWhere('document.exclusao_solicitada_em IS NOT NULL');
  }
  if (filter.departamentoId) {
    const doDepartamento = soDoDono(filter)
      ? 'document.departamento_id = :departamentoId'
      : `(document.departamento_id = :departamentoId OR document.id IN (
          SELECT onde.document_id FROM document_access_departments onde WHERE onde.departamento_id = :departamentoId
        ))`;
    qb.andWhere(
      filter.incluirSemDepartamento
        ? `(${doDepartamento} OR document.departamento_id IS NULL)`
        : doDepartamento,
      { departamentoId: filter.departamentoId },
    );
  }
  if (filter.dossieId !== undefined) {
    qb.andWhere('document.dossie_id = :dossieId', { dossieId: filter.dossieId });
  }
  if (filter.semDossie) {
    qb.andWhere('document.dossie_id IS NULL');
  }
  if (filter.classeId) {
    // Documento avulso tem Classe própria; em Dossiê, vale a Classe do Dossiê.
    qb.andWhere('(document.classe_id = :classeId OR dossie.classe_id = :classeId)', {
      classeId: filter.classeId,
    });
  }
  if (filter.semClasse) {
    qb.andWhere('document.classe_id IS NULL');
  }
  if (filter.comClasse) {
    qb.andWhere('(document.classe_id IS NOT NULL OR dossie.classe_id IS NOT NULL)');
  }
  if (filter.fase) {
    qb.andWhere('document.fase = :fase', { fase: filter.fase });
  }
  if (filter.aptoTransferencia) {
    qb.andWhere(aptoTransferenciaSqlFragment(), cicloDeVidaSqlParams());
  }
  if (filter.nivelAcesso) {
    qb.andWhere('document.nivelAcesso IN (:...niveisAcesso)', {
      niveisAcesso: filter.nivelAcesso,
    });
  }
  if (filter.validade) {
    qb.andWhere(validadeSqlFragment(filter.validade), validadeSqlParams());
  }
  if (filter.search) {
    qb.andWhere('(document.nome ILIKE :search OR document.arquivo_nome ILIKE :search)', {
      search: `%${filter.search}%`,
    });
  }
  const { sql, parametros } = documentosVisiveisSql(filter.acesso);
  qb.andWhere(sql, parametros);
}
