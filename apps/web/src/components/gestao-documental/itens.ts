import {
  DESTINACAO_FINAL,
  IMPEDIMENTO_ITEM,
  type DestinacaoFinal,
  type ImpedimentoItem,
  type ItemGestaoDto,
  type ItemRef,
} from '@ged/types';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { quantos } from '@/lib/quantos';

/** O id sozinho não basta: um Dossiê e um Documento são itens diferentes. */
export const chaveDoItem = ({ tipo, id }: ItemRef): string => `${tipo}:${id}`;

export const refDoItem = ({ tipo, id }: ItemRef): ItemRef => ({ tipo, id });

export const DESTINACAO_ROTULO: Readonly<Record<DestinacaoFinal, string>> = {
  [DESTINACAO_FINAL.ELIMINACAO]: 'Eliminação',
  [DESTINACAO_FINAL.GUARDA_PERMANENTE]: 'Guarda permanente',
};

/** Por que a pessoa não pode agir no item. Não diz quais Documentos ela não vê, nem quantos. */
export const MOTIVO_DO_IMPEDIMENTO: Readonly<Record<ImpedimentoItem, string>> = {
  [IMPEDIMENTO_ITEM.SEM_PERMISSAO]: 'Você não tem permissão para agir neste item.',
  [IMPEDIMENTO_ITEM.GUARDA_ITENS_SEM_ACESSO]: 'Este Dossiê guarda itens a que você não tem acesso.',
  [IMPEDIMENTO_ITEM.EM_LISTAGEM]: 'Está em uma Listagem de eliminação em andamento.',
  [IMPEDIMENTO_ITEM.DENTRO_DE_DOSSIE]: 'Está em um Dossiê, que é avaliado inteiro: só pode ser mantido.',
  [IMPEDIMENTO_ITEM.PRAZO_NAO_CUMPRIDO]: 'Os prazos de guarda ainda não foram cumpridos até o fim da Fase Intermediária: só pode ser mantido.',
};

export const motivoDoImpedimento = ({ impedimento }: ItemGestaoDto): string | undefined =>
  impedimento === null ? undefined : MOTIVO_DO_IMPEDIMENTO[impedimento];

/** A data do prazo já chegou? Sem regra não há prazo. */
export const cumpriuOPrazo = ({ regra }: Pick<ItemGestaoDto, 'regra'>): boolean =>
  regra !== null && regra.cumpridoEm.slice(0, 10) <= hojeNoFusoDaInstancia();

/** "2 dossiês e 1 documento avulso, com 49 documentos". */
export function resumoDaSelecao(itens: readonly ItemGestaoDto[]): string {
  const dossies = itens.filter(({ tipo }) => tipo === 'DOSSIE').length;
  const avulsos = itens.length - dossies;
  const partes = [
    dossies > 0 && quantos(dossies, 'dossiê', 'dossiês'),
    avulsos > 0 && quantos(avulsos, 'documento avulso', 'documentos avulsos'),
  ].filter(Boolean);
  const total = itens.reduce((soma, { documentos }) => soma + documentos, 0);
  return `${partes.join(' e ')}${dossies > 0 ? `, com ${quantos(total, 'documento', 'documentos')}` : ''}`;
}
