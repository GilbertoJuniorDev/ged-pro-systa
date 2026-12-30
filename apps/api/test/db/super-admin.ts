import type { DataSource, EntityManager } from 'typeorm';

/** Por SQL, como a carga inicial: a entidade não grava esta coluna. */
export async function tornarSuperAdmin(banco: DataSource | EntityManager, id: string): Promise<void> {
  await banco.query('UPDATE "users" SET "super_admin" = true WHERE "id" = $1', [id]);
}
