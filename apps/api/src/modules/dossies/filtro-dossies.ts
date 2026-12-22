import type { SelectQueryBuilder } from 'typeorm';
import type { Dossie } from '@ged/database';
import type { DossieQueryFilter } from './interfaces/dossie-repository.interface';

// Único predicado da lista, do total, dos indicadores e do Dashboard: filtro novo entra aqui e
// vale em todos. Requer o alias `dossie`.
export function aplicarFiltroDeDossies(
  qb: SelectQueryBuilder<Dossie>,
  filter: DossieQueryFilter,
): void {
  if (filter.departamentoId) {
    qb.andWhere('dossie.departamento_id = :departamentoId', {
      departamentoId: filter.departamentoId,
    });
  } else if (filter.allowedDepartamentoIds) {
    qb.andWhere('dossie.departamento_id = ANY(:allowedDepartamentoIds)', {
      allowedDepartamentoIds: [...filter.allowedDepartamentoIds],
    });
  }
  if (filter.arquivoId !== undefined) {
    qb.andWhere('dossie.arquivo_id = :arquivoId', { arquivoId: filter.arquivoId });
  }
  if (filter.status) {
    qb.andWhere('dossie.status = :status', { status: filter.status });
  }
  if (filter.classeId) {
    qb.andWhere('dossie.classe_id = :classeId', { classeId: filter.classeId });
  }
  if (filter.semClasse) {
    qb.andWhere('dossie.classe_id IS NULL');
  }
  if (filter.comClasse) {
    qb.andWhere('dossie.classe_id IS NOT NULL');
  }
  if (filter.semArquivo) {
    qb.andWhere('dossie.arquivo_id IS NULL');
  }
  if (filter.search) {
    qb.andWhere('(dossie.nome ILIKE :search OR dossie.descricao ILIKE :search)', {
      search: `%${filter.search}%`,
    });
  }
}
