import { ForbiddenException } from '@nestjs/common';
import type { NivelAcesso } from '@ged/database';
import { RECUSA_SO_LEITURA } from './acesso';

/*
 * Um pedido que altera um item pede uma permissão para cada parte que muda. O que cada uma exige se decide em
 * `acesso-ao-documento.ts` e `acesso-ao-arquivo-e-dossie.ts`; aqui, o que é igual para os três.
 */

interface Recusas<A extends string> {
  readonly pode: (acao: A) => boolean;
  readonly mensagens: Readonly<Record<A, string>>;
  /** O departamento do item está inativo: o motivo é esse, e não a permissão. */
  readonly inativo: boolean;
}

/** Para quem já vê o item: falte uma destas ações, 403. */
export function exigirAcoes<A extends string>(acoes: readonly A[], { pode, mensagens, inativo }: Recusas<A>): void {
  const falta = acoes.find((acao) => !pode(acao));
  if (falta === undefined) return;
  // Baixar não muda nada: a recusa dele é sempre a da permissão.
  throw new ForbiddenException(inativo && falta !== 'BAIXAR' ? RECUSA_SO_LEITURA : mensagens[falta]);
}

/** As ações das partes que mudam. Um pedido que não muda nada ainda pede a de editar. */
export function acoesDoPedido<A extends string>(
  partes: ReadonlyArray<readonly [muda: boolean, acao: A]>,
  semMudanca: A,
): readonly A[] {
  const exigidas = partes.flatMap(([muda, acao]) => (muda ? [acao] : []));
  return exigidas.length > 0 ? exigidas : [semMudanca];
}

export const trazDados = (dados: object): boolean => Object.values(dados).some((valor) => valor !== undefined);

/** O nível enviado como já está, ou nenhum, não é escolha. */
export const mudaDeNivel = (pedido: NivelAcesso | null | undefined, atual: NivelAcesso): boolean =>
  (pedido ?? atual) !== atual;
