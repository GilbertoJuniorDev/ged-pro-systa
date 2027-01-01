import type { DestinacaoFinal } from './index';

/** Um Dossiê inteiro ou um Documento avulso. */
export const TIPO_ITEM = { DOSSIE: 'DOSSIE', DOCUMENTO: 'DOCUMENTO' } as const;
export type TipoItem = (typeof TIPO_ITEM)[keyof typeof TIPO_ITEM];

export interface ItemRef {
  readonly tipo: TipoItem;
  readonly id: string;
}

export const DECISAO_AVALIACAO = {
  ELIMINAR: 'ELIMINAR',
  PERMANENTE: 'PERMANENTE',
  PRORROGAR: 'PRORROGAR',
} as const;
export type DecisaoAvaliacao = (typeof DECISAO_AVALIACAO)[keyof typeof DECISAO_AVALIACAO];

/** A regra que levou o item à Avaliação. Datas em 'YYYY-MM-DD'. */
export interface RegraAplicadaDto {
  readonly classeCodigo: string;
  readonly classeNome: string;
  readonly temporalidadeVersao: number;
  readonly inicioContagem: string;
  readonly cumpridoEm: string;
  readonly destinacaoPrevista: DestinacaoFinal;
}

export interface AvaliacaoDto {
  readonly decisao: DecisaoAvaliacao;
  readonly justificativa: string | null;
  readonly prorrogadoAte: string | null;
  readonly decididoPorNome: string | null;
  readonly decididoEm: string;
}

/** Por que a pessoa não pode agir no item. Nunca diz quais nem quantos Documentos ela não vê. */
export const IMPEDIMENTO_ITEM = {
  SEM_PERMISSAO: 'SEM_PERMISSAO',
  GUARDA_ITENS_SEM_ACESSO: 'GUARDA_ITENS_SEM_ACESSO',
  EM_LISTAGEM: 'EM_LISTAGEM',
  /** Só em Enviados para avaliação, como o seguinte: o Dossiê é que se avalia. */
  DENTRO_DE_DOSSIE: 'DENTRO_DE_DOSSIE',
  PRAZO_NAO_CUMPRIDO: 'PRAZO_NAO_CUMPRIDO',
} as const;
export type ImpedimentoItem = (typeof IMPEDIMENTO_ITEM)[keyof typeof IMPEDIMENTO_ITEM];

/** O que falta para o item ter prazo. Sem Classe ou sem Temporalidade, não pode ser transferido. */
export const PENDENCIA_ITEM = {
  SEM_CLASSE: 'SEM_CLASSE',
  SEM_TEMPORALIDADE: 'SEM_TEMPORALIDADE',
  CONTAGEM_NAO_INICIADA: 'CONTAGEM_NAO_INICIADA',
} as const;
export type PendenciaItem = (typeof PENDENCIA_ITEM)[keyof typeof PENDENCIA_ITEM];

/** Quem enviou o Documento para a Avaliação pelo Acervo, e por quê. */
export interface EnvioParaAvaliacaoDto {
  readonly motivo: string;
  readonly enviadoPorNome: string | null;
  readonly enviadoEm: string;
}

export interface ItemGestaoDto extends ItemRef {
  readonly nome: string;
  readonly numeroProtocolo: string | null;
  readonly documentos: number;
  /** Nulo se não há Classe ou Temporalidade, ou se a contagem não começou. */
  readonly regra: RegraAplicadaDto | null;
  /** Por que `regra` é nula. */
  readonly pendencia?: PendenciaItem | null;
  /** Só na aba Enviados para avaliação. */
  readonly envio?: EnvioParaAvaliacaoDto | null;
  readonly avaliacao: AvaliacaoDto | null;
  readonly localizacao: string | null;
  readonly impedimento: ImpedimentoItem | null;
}

export interface PaginaDeItens {
  readonly data: readonly ItemGestaoDto[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

/** `GET /avaliacao?departamentoId&aba&page&limit` */
export const ABA_AVALIACAO = {
  ELIMINACAO: 'ELIMINACAO',
  RECOLHIMENTO: 'RECOLHIMENTO',
  ENVIADOS: 'ENVIADOS',
} as const;
export type AbaAvaliacao = (typeof ABA_AVALIACAO)[keyof typeof ABA_AVALIACAO];

/** `POST /avaliacao` */
export interface AvaliarInput {
  readonly itens: readonly ItemRef[];
  readonly decisao: DecisaoAvaliacao;
  readonly justificativa?: string;
  readonly prorrogadoAte?: string;
}

/** `POST /avaliacao/envios` e `DELETE /avaliacao/envios/:documentId` (manter como está). */
export interface EnviarParaAvaliacaoInput {
  readonly documentId: string;
  readonly motivo: string;
}

export const TIPO_ATO = { TRANSFERENCIA: 'TRANSFERENCIA', RECOLHIMENTO: 'RECOLHIMENTO' } as const;
export type TipoAto = (typeof TIPO_ATO)[keyof typeof TIPO_ATO];

/**
 * `POST /atos`, que devolve o `AtoDto`. O que pode ser transferido ou recolhido é
 * `GET /atos/itens?tipo&departamentoId&classeId&aptos&page&limit` (`PaginaDeItens`). Em TRANSFERENCIA vem
 * tudo o que está na Fase Corrente, também o que tem `pendencia`, e `regra.cumpridoEm` é o fim do prazo
 * Corrente, que pode ser uma data futura; `aptos=true` deixa só os que já o cumpriram. A rota de um
 * Documento só, `PATCH /documents/:id/transferir`, recebe `{ justificativa }`.
 */
export interface RegistrarAtoInput {
  readonly tipo: TipoAto;
  readonly departamentoId: string;
  readonly itens: readonly ItemRef[];
  /** Obrigatória se algum item for transferido antes do prazo. */
  readonly justificativa?: string;
  readonly novaLocalizacao?: string;
}

/** `GET /atos?tipo&departamentoId&page&limit` (`PaginatedResult<AtoDto>`); o PDF é `GET /atos/:id/pdf`. */
export interface AtoDto {
  readonly id: string;
  readonly tipo: TipoAto;
  /** NN/AAAA */
  readonly numero: string;
  readonly itens: number;
  readonly documentos: number;
  readonly registradoPorNome: string | null;
  readonly registradoEm: string;
}

export const STATUS_LISTAGEM = {
  MONTADA: 'MONTADA',
  APROVADA: 'APROVADA',
  EM_EDITAL: 'EM_EDITAL',
  EXECUTADA: 'EXECUTADA',
  RECUSADA: 'RECUSADA',
  CANCELADA: 'CANCELADA',
} as const;
export type StatusListagem = (typeof STATUS_LISTAGEM)[keyof typeof STATUS_LISTAGEM];

/** A API recusa a execução enquanto for falso, e a tela explica. */
export const EXECUCAO_DE_ELIMINACAO_DISPONIVEL: boolean = false;

export const ACOES_NA_LISTAGEM = ['APROVAR', 'RECUSAR', 'PUBLICAR_EDITAL', 'EXECUTAR', 'CANCELAR'] as const;
export type AcaoNaListagem = (typeof ACOES_NA_LISTAGEM)[number];

/** Cópia do item no momento da montagem: continua igual depois da execução. */
export interface ItemDaListagemDto extends ItemRef {
  readonly nome: string;
  readonly classe: string;
  readonly dataInicial: string;
  readonly dataFinal: string;
  readonly documentos: number;
  readonly temSuporteFisico: boolean;
  readonly metodoDescarte: string | null;
}

/** `GET /eliminacao/listagens?departamentoId&page&limit` (`PaginatedResult<ListagemResumoDto>`) */
export interface ListagemResumoDto {
  readonly id: string;
  readonly numero: string;
  readonly status: StatusListagem;
  readonly itens: number;
  readonly documentos: number;
  readonly montadaPorNome: string | null;
  readonly montadaEm: string;
}

/**
 * `GET /eliminacao/listagens/:id`. PDFs: `/pdf/listagem`, `/pdf/edital` e `/pdf/termo`.
 * Atos: `POST /eliminacao/listagens` e, nela, `/aprovar`, `/recusar` (`RecusarListagemInput`), `/edital`, `/executar` e `/cancelar`.
 */
export interface ListagemDto extends Omit<ListagemResumoDto, 'itens'> {
  readonly itens: readonly ItemDaListagemDto[];
  /** Quem consulta é quem a montou: não aprova, não recusa nem executa, só cancela. */
  readonly montadaPorVoce?: boolean;
  readonly decididaPorNome: string | null;
  readonly decididaEm: string | null;
  readonly motivoRecusa: string | null;
  readonly editalPublicadoEm: string | null;
  readonly editalAte: string | null;
  readonly executadaPorNome: string | null;
  readonly executadaEm: string | null;
  readonly acoes: readonly AcaoNaListagem[];
}

/** O que pode entrar em uma Listagem é `GET /eliminacao/itens?departamentoId&page&limit` (`PaginaDeItens`). */
export interface MontarListagemInput {
  readonly departamentoId: string;
  readonly itens: readonly ItemRef[];
}

export interface RecusarListagemInput {
  readonly motivo: string;
}

export interface ExecutarListagemInput {
  /** O número da Listagem, digitado por quem executa. */
  readonly confirmacao: string;
  readonly descartes: readonly (ItemRef & { readonly metodo: string })[];
}

export interface MembroDaComissao {
  readonly nome: string;
  readonly cargo: string;
}

/** `GET` e `PUT /company/avaliacao` */
export interface ConfiguracaoDaAvaliacao {
  readonly comissao: readonly MembroDaComissao[];
  readonly editalObrigatorio: boolean;
  readonly editalPrazoDias: number;
}
