import type { EntityManager } from 'typeorm';

export const PESSOAS_POR_PERFIL = `
  SELECT "perfil_id" AS "perfilId", COUNT(DISTINCT "usuario_id")::int AS "pessoas"
  FROM (
    SELECT "perfil_empresa_id" AS "perfil_id", "id" AS "usuario_id" FROM "users" WHERE "perfil_empresa_id" IS NOT NULL
    UNION ALL
    SELECT "perfil_id", "usuario_id" FROM "user_departments"
  ) AS "recebidos"
  GROUP BY "perfil_id"
`;

/** Quantas pessoas têm cada perfil, ativas ou não. O mesmo em vários departamentos conta uma vez. */
export async function pessoasPorPerfil(manager: EntityManager): Promise<ReadonlyMap<string, number>> {
  const linhas: { readonly perfilId: string; readonly pessoas: number }[] = await manager.query(PESSOAS_POR_PERFIL);
  return new Map(linhas.map(({ perfilId, pessoas }) => [perfilId, pessoas]));
}
