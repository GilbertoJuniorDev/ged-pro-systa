import type { EntityManager } from 'typeorm';
import { Company, MODO_USO, type ModoUso } from '@ged/database';

/**
 * O Modo de uso para quem já está em uma transação e só pode ler pelo `manager` dela. Fora disso, use
 * `ModoUsoService`. Sem Company cadastrada, vale o GED, como lá.
 */
export async function lerModoUso(manager: EntityManager): Promise<ModoUso> {
  const company = await manager.findOne(Company, { where: {} });
  return company?.modoUso ?? MODO_USO.GED;
}
