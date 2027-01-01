import { DESTINACAO_FINAL, DOCUMENT_FASE } from '@ged/database';
import type { Avaliacao, Classe, DestinacaoFinal, Document, Dossie } from '@ged/database';
import { PENDENCIA_ITEM, TIPO_ITEM, type PendenciaItem, type RegraAplicadaDto, type TipoItem } from '@ged/types';
import { calcularCicloDeVida, inicioDoIntermediario, type CicloDeVida } from '../../documents/ciclo-de-vida';
import { encerramentoDoDocumento, toIsoDate } from '../../documents/documents.service';

/*
 * O item da Gestão documental (docs/specs/gestao-documental.md): um Dossiê inteiro ou um Documento avulso.
 * Os prazos saem sempre de `calcularCicloDeVida`; `itens-da-gestao.repository.ts` lista com o espelho dele em SQL.
 */
export interface ItemDaGestao {
  readonly tipo: TipoItem;
  readonly id: string;
  readonly nome: string;
  readonly numeroProtocolo: string | null;
  readonly departamentoId: string | null;
  readonly dossie: Dossie | null;
  /** Um Documento de dentro de um Dossiê só aparece em "Enviados para avaliação". */
  readonly dentroDeDossie: boolean;
  readonly classe: Classe | null;
  /** Fora da Lixeira, também os que a pessoa não vê: a regra vale para o item inteiro. */
  readonly documentos: readonly Document[];
  readonly visiveis: ReadonlySet<string>;
  /** A decisão em vigor. */
  readonly avaliacao: Avaliacao | null;
  readonly emListagem: boolean;
  readonly localizacao: string | null;
}

export interface PrazoDoItem {
  readonly regra: RegraAplicadaDto | null;
  readonly pendencia: PendenciaItem | null;
}

const cicloDe = (documento: Document, agora: Date): CicloDeVida =>
  calcularCicloDeVida({ ...documento, dataEncerramento: encerramentoDoDocumento(documento) }, agora);

export const temOculto = ({ documentos, visiveis }: ItemDaGestao): boolean => documentos.some(({ id }) => !visiveis.has(id));

export const naCorrente = ({ documentos }: ItemDaGestao): readonly Document[] =>
  documentos.filter(({ fase }) => fase === DOCUMENT_FASE.CORRENTE);

export const naIntermediaria = ({ documentos }: ItemDaGestao): readonly Document[] =>
  documentos.filter(({ fase }) => fase === DOCUMENT_FASE.INTERMEDIARIA);

/** Eliminação só se a de todos os Documentos for; o que já foi recolhido nunca se elimina. */
export const destinacaoPrevista = ({ documentos }: ItemDaGestao): DestinacaoFinal =>
  documentos.length > 0 &&
  documentos.every(
    ({ fase, temporalidade }) =>
      fase !== DOCUMENT_FASE.PERMANENTE && temporalidade?.destinacao === DESTINACAO_FINAL.ELIMINACAO,
  )
    ? DESTINACAO_FINAL.ELIMINACAO
    : DESTINACAO_FINAL.GUARDA_PERMANENTE;

/** Na Fase Intermediária, com o prazo cumprido por todos os Documentos: é o que se avalia. */
export const cumpriuOsPrazos = (item: ItemDaGestao, agora: Date): boolean =>
  naIntermediaria(item).length > 0 &&
  item.documentos.every(
    (documento) => documento.fase === DOCUMENT_FASE.PERMANENTE || cicloDe(documento, agora).aguardandoDestinacao,
  );

/** O prazo Corrente cumprido por todos os que ainda estão nela. */
export const aptoATransferir = (item: ItemDaGestao, agora: Date): boolean =>
  naCorrente(item).length > 0 && naCorrente(item).every((documento) => cicloDe(documento, agora).aptoTransferencia);

interface Prazo {
  readonly inicio: string;
  readonly fim: Date;
}

/** O prazo da Fase Corrente, que se cumpre para transferir. */
export const prazoCorrente = (item: ItemDaGestao, agora: Date): PrazoDoItem =>
  prazoDoItem(item, naCorrente(item), (documento) => {
    const { vencimentoCorrente } = cicloDe(documento, agora);
    return vencimentoCorrente && { inicio: inicioDaContagem(documento), fim: vencimentoCorrente };
  });

/**
 * O prazo de guarda inteiro, que se cumpre para avaliar. Ainda na Corrente, conta como se a transferência
 * fosse no fim do prazo dela: antes disso ele não acaba.
 */
export const prazoDeGuarda = (item: ItemDaGestao, agora: Date): PrazoDoItem => {
  const contam = item.documentos.filter(({ fase }) => fase !== DOCUMENT_FASE.PERMANENTE);
  return prazoDoItem(item, contam, (documento) => {
    const { vencimentoCorrente, vencimentoIntermediario } = cicloDe(documento, agora);
    if (!vencimentoCorrente) return null;
    if (vencimentoIntermediario) {
      const inicio = inicioDoIntermediario(documento.faseDesde, vencimentoCorrente) ?? vencimentoCorrente;
      return { inicio: toIsoDate(inicio), fim: vencimentoIntermediario };
    }
    const transferido = calcularCicloDeVida(
      { ...documento, fase: DOCUMENT_FASE.INTERMEDIARIA, faseDesde: vencimentoCorrente, dataEncerramento: encerramentoDoDocumento(documento) },
      agora,
    );
    return transferido.vencimentoIntermediario && { inicio: inicioDaContagem(documento), fim: transferido.vencimentoIntermediario };
  });
};

// Só depois de haver um vencimento: sem início, não há.
function inicioDaContagem(documento: Document): string {
  const encerramento = encerramentoDoDocumento(documento);
  return toIsoDate(
    documento.temporalidade?.eventoInicio === 'ENCERRAMENTO_DOSSIE' && encerramento ? encerramento : documento.dataDocumento,
  );
}

// O item cumpre quando o último Documento cumpre: a regra mostrada é a dele.
function prazoDoItem(
  item: ItemDaGestao,
  documentos: readonly Document[],
  prazoDe: (documento: Document) => Prazo | null,
): PrazoDoItem {
  if (documentos.length === 0) return { regra: null, pendencia: null };
  const { classe } = item;
  if (!classe) return { regra: null, pendencia: PENDENCIA_ITEM.SEM_CLASSE };
  let ultimo: { readonly prazo: Prazo; readonly versao: number } | undefined;
  let naoComecou = false;
  for (const documento of documentos) {
    if (!documento.temporalidade) return { regra: null, pendencia: PENDENCIA_ITEM.SEM_TEMPORALIDADE };
    const prazo = prazoDe(documento);
    if (!prazo) naoComecou = true;
    else if (!ultimo || prazo.fim > ultimo.prazo.fim) ultimo = { prazo, versao: documento.temporalidade.versao };
  }
  if (naoComecou || !ultimo) return { regra: null, pendencia: PENDENCIA_ITEM.CONTAGEM_NAO_INICIADA };
  return {
    regra: {
      classeCodigo: classe.codigo,
      classeNome: classe.nome,
      temporalidadeVersao: ultimo.versao,
      inicioContagem: ultimo.prazo.inicio,
      cumpridoEm: toIsoDate(ultimo.prazo.fim),
      destinacaoPrevista: destinacaoPrevista(item),
    },
    pendencia: null,
  };
}

/** "o Dossiê “Contratos 2020”" ou "o Documento “Ata”", para as recusas. */
export const nomeDoItem = ({ tipo, nome }: Pick<ItemDaGestao, 'tipo' | 'nome'>): string =>
  `${tipo === TIPO_ITEM.DOSSIE ? 'O Dossiê' : 'O Documento'} “${nome}”`;
