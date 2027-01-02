import { ConflictException, ForbiddenException, NotFoundException, type HttpException } from '@nestjs/common';
import type { ItemRef } from '@ged/types';
import { chaveDe } from './itens-da-gestao.repository';
import type { ItemDaGestao } from './item-da-gestao';

export type Recusa = 'NAO_ENCONTRADO' | 'PROIBIDO' | 'CONFLITO';

export interface ItemRecusado extends ItemRef {
  readonly motivo: string;
  readonly recusa: Recusa;
}

export const recusado = (item: ItemRef, recusa: Recusa, motivo: string): ItemRecusado => ({
  tipo: item.tipo,
  id: item.id,
  motivo,
  recusa,
});

/** Os pedidos que não vieram: não existem, foram para a Lixeira ou a pessoa não os vê. É a mesma recusa. */
export function naoEncontrados(refs: readonly ItemRef[], itens: readonly ItemDaGestao[]): ItemRecusado[] {
  const achados = new Set(itens.map(chaveDe));
  return refs
    .filter((ref) => !achados.has(chaveDe(ref)))
    .map((ref) => recusado(ref, 'NAO_ENCONTRADO', 'Um dos itens não foi encontrado. Atualize a página e tente de novo'));
}

/** O lote é gravado inteiro ou não é: um item recusado recusa todos, e `details` diz quais são. */
export function exigirTodos(recusados: readonly ItemRecusado[]): void {
  const [primeiro] = recusados;
  if (!primeiro) return;
  throw excecaoDe(recusados, {
    message:
      recusados.length === 1
        ? primeiro.motivo
        : `${recusados.length} itens não podem entrar neste ato. ${primeiro.motivo}`,
    details: { itens: recusados.map(({ tipo, id, motivo }) => ({ tipo, id, motivo })) },
  });
}

function excecaoDe(recusados: readonly ItemRecusado[], corpo: object): HttpException {
  if (recusados.every(({ recusa }) => recusa === 'NAO_ENCONTRADO')) return new NotFoundException(corpo);
  if (recusados.every(({ recusa }) => recusa === 'PROIBIDO')) return new ForbiddenException(corpo);
  return new ConflictException(corpo);
}
