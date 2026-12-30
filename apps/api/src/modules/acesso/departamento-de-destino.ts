import { BadRequestException } from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import { Department } from '@ged/database';
import { RECUSA_DE_ITEM_NOVO } from './acesso';

/**
 * Lê os departamentos com a linha travada até o fim da transação: enquanto ela dura, nenhum é inativado,
 * removido nem muda de sigla (`AtualizarDepartamentoUseCase`, `RemoverDepartamentoUseCase`), e o que se lê já
 * é o que um pedido anterior deixou. Traz só os que existem.
 */
export async function travarDepartamentos(
  manager: EntityManager,
  ids: readonly string[],
): Promise<ReadonlyMap<string, Department>> {
  if (ids.length === 0) return new Map();
  const departamentos = await manager.find(Department, {
    where: { id: In([...new Set(ids)]) },
    // Sempre na mesma ordem: dois pedidos com os mesmos departamentos não travam um ao outro.
    order: { id: 'ASC' },
    lock: { mode: 'pessimistic_read' },
  });
  return new Map(departamentos.map((departamento) => [departamento.id, departamento]));
}

/**
 * Chame na transação que grava algo num departamento: um item, um perfil, um compartilhamento, o limite de
 * uma Classe. Só segue se todos existem e estão ativos, e assim ficam até o fim dela. Não confere permissão.
 */
export async function exigirDestinos(manager: EntityManager, ids: readonly string[]): Promise<void> {
  const departamentos = await travarDepartamentos(manager, ids);
  for (const id of ids) conferido(departamentos.get(id.toLowerCase()));
}

/** Como `exigirDestinos`, para quem precisa do que o departamento traz. */
export async function exigirDestino(manager: EntityManager, id: string): Promise<Department> {
  return conferido((await travarDepartamentos(manager, [id])).get(id.toLowerCase()));
}

function conferido(departamento: Department | undefined): Department {
  if (!departamento) throw new BadRequestException('Departamento não encontrado');
  if (!departamento.isActive) throw new BadRequestException(RECUSA_DE_ITEM_NOVO);
  return departamento;
}
