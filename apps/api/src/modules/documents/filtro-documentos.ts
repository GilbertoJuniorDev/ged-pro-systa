import type { SelectQueryBuilder } from 'typeorm';
import type { Document } from '@ged/database';
import { accessScopeSqlFragment, escopoDeEscritaSqlFragment } from './access-scope';
import { aptoTransferenciaSqlFragment, cicloDeVidaSqlParams } from './ciclo-de-vida-sql';
import { validadeSqlFragment, validadeSqlParams } from './validade';
import type { DocumentQueryFilter } from './interfaces/document-repository.interface';

// Único predicado da lista, do total, dos indicadores e do Dashboard: filtro novo entra aqui e
// vale em todos. Requer os alias `document` e `dossie`.
export function aplicarFiltroDeDocumentos(
  qb: SelectQueryBuilder<Document>,
  filter: DocumentQueryFilter,
): void {
  qb.andWhere(
    filter.lixeira ? 'document.excluido_em IS NOT NULL' : 'document.excluido_em IS NULL',
  );
  if (filter.exclusaoPendente) {
    qb.andWhere('document.exclusao_solicitada_em IS NOT NULL');
  }
  if (filter.departamentoId) {
    qb.andWhere(
      filter.incluirSemDepartamento
        ? '(document.departamento_id = :departamentoId OR document.departamento_id IS NULL)'
        : 'document.departamento_id = :departamentoId',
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
  if (filter.accessScope) {
    const { userId, userDepartamentoIds } = filter.accessScope;
    qb.andWhere(accessScopeSqlFragment('document'), { userDepartamentoIds, userId });
    if (filter.somenteAlteraveis) {
      qb.andWhere(escopoDeEscritaSqlFragment('document'), { userDepartamentoIds, userId });
    }
  }
}
