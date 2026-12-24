import type { SelectQueryBuilder } from 'typeorm';
import type { Arquivo } from '@ged/database';
import type { ArquivoQueryFilter } from './interfaces/arquivo-repository.interface';

// Único predicado da lista, do total, dos indicadores e do Dashboard: filtro novo entra aqui e
// vale em todos. Requer o alias `arquivo`.
export function aplicarFiltroDeArquivos(
  qb: SelectQueryBuilder<Arquivo>,
  filter: ArquivoQueryFilter,
): void {
  if (filter.departamentoId) {
    qb.andWhere(
      `(arquivo.departamento_id = :departamentoId
        OR EXISTS (
          SELECT 1 FROM arquivo_departments ad
          WHERE ad.arquivo_id = arquivo.id AND ad.departamento_id = :departamentoId
        ))`,
      { departamentoId: filter.departamentoId },
    );
  }
  if (filter.status) {
    qb.andWhere('arquivo.status = :status', { status: filter.status });
  }
  if (filter.ano) {
    qb.andWhere('arquivo.ano = :ano', { ano: filter.ano });
  }
  if (filter.nivelAcesso) {
    qb.andWhere('arquivo.nivelAcesso IN (:...niveisAcesso)', { niveisAcesso: filter.nivelAcesso });
  }
  if (filter.search) {
    qb.andWhere('(arquivo.nome ILIKE :search OR arquivo.codigo ILIKE :search)', {
      search: `%${filter.search}%`,
    });
  }
  if (filter.enderecamentoIds) {
    qb.andWhere('arquivo.enderecamento_id = ANY(:enderecamentoIds)', {
      enderecamentoIds: [...filter.enderecamentoIds],
    });
  }
  if (filter.allowedDepartamentoIds) {
    qb.andWhere(
      `(arquivo.departamento_id = ANY(:allowedDepartamentoIds)
        OR EXISTS (
          SELECT 1 FROM arquivo_departments ad
          WHERE ad.arquivo_id = arquivo.id AND ad.departamento_id = ANY(:allowedDepartamentoIds)
        ))`,
      { allowedDepartamentoIds: [...filter.allowedDepartamentoIds] },
    );
  }
}
