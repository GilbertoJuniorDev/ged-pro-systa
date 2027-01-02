import type { DestinacaoFinal, NivelAcesso, DocumentFase, OrigemDocumento } from '@ged/database';
import type { DepartamentoAdicionalDto, Fundamento } from '@ged/types';
import type { SituacaoDocumento } from '../ciclo-de-vida';
import { estaVencido } from '../validade';

// Pedido de exclusão aguardando aprovação (GED) — o selo "Exclusão pendente".
export interface ExclusaoPendenteResponse {
  readonly solicitadaEm: Date;
  readonly solicitadaPor: string | null;
  readonly motivo: string;
}

export interface TipoDocumentalResumo {
  readonly id: string;
  readonly nome: string;
}

export interface ClasseResumo {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
}

// Campos do ciclo de vida (GED). No RED a resposta os omite: Fase, prazo e Destinação não
// existem para o usuário (spec #30, "Modo de uso").
interface CicloDeVidaResponseInput {
  temporalidadeId: string | null;
  temporalidadeVersao: number | null;
  destinacao: DestinacaoFinal | null;
  fase: DocumentFase;
  faseDesde: Date | string;
  vencimentoCorrente: Date | string | null;
  vencimentoIntermediario: Date | string | null;
  aptoTransferencia: boolean;
  aguardandoDestinacao: boolean;
}

// Input shape for the DTO. Postgres `date` columns (validade, dataDocumento,
// faseDesde) arrive from TypeORM as 'YYYY-MM-DD' strings, but are Date objects
// when just set in memory; the derived vencimento* fields come in as Date from calcularCicloDeVida.
// Accept both and normalize to 'YYYY-MM-DD' in the constructor. `timestamp` columns
// (createdAt/updatedAt) stay as Date and serialize to full ISO — the correct shape for them.
interface DocumentResponseInput {
  id: string;
  nome: string;
  descricao: string | null;
  validade: Date | string | null;
  nivelAcesso: NivelAcesso;
  fundamento: Fundamento | null;
  fundamentoTexto: string | null;
  departamentoId: string | null;
  classeId: string | null;
  classe: ClasseResumo | null;
  dossieId: string | null;
  numeroProtocolo: string;
  hashSha256: string | null;
  dataDocumento: Date | string;
  origem: OrigemDocumento | null;
  tipoDocumentalId: string | null;
  tipoDocumental: TipoDocumentalResumo | null;
  interessadoNome: string | null;
  interessadoDocumento: string | null;
  arquivoNome: string;
  arquivoMimeType: string;
  arquivoTamanho: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  // `null` = modo RED: campos do ciclo de vida omitidos.
  cicloDeVida: CicloDeVidaResponseInput | null;
  // `null` = modo GED: a Situação não existe (vale a Fase).
  situacao: SituacaoDocumento | null;
  destaque: boolean;
  exigeCadastro: boolean;
  departamentosAdicionais: readonly DepartamentoAdicionalDto[];
  acessoUsuarioIds: string[];
  exclusaoPendente: ExclusaoPendenteResponse | null;
}

export class DocumentResponseDto {
  readonly id!: string;
  readonly nome!: string;
  readonly descricao!: string | null;
  readonly validade!: string | null;
  readonly vencido!: boolean;
  readonly nivelAcesso!: NivelAcesso;
  // Nulo no Público e, nos demais, se nunca foi informado ("não informado").
  readonly fundamento!: Fundamento | null;
  readonly fundamentoTexto!: string | null;
  readonly departamentoId!: string | null;
  // Classe própria (documento avulso) ou, para documento em Dossiê, a Classe do Dossiê.
  readonly classeId!: string | null;
  readonly classe!: ClasseResumo | null;
  readonly dossieId!: string | null;
  // AAAA/NNNNNN, dado ao Protocolar.
  readonly numeroProtocolo!: string;
  // SHA-256 (hex) do Conteúdo; nulo só em documento antigo ainda sem backfill.
  readonly hashSha256!: string | null;
  readonly dataDocumento!: string;
  // Nula em documento antigo ("não informado").
  readonly origem!: OrigemDocumento | null;
  // Nulo em documento antigo ("não informado").
  readonly tipoDocumentalId!: string | null;
  readonly tipoDocumental!: TipoDocumentalResumo | null;
  readonly interessadoNome!: string | null;
  readonly interessadoDocumento!: string | null;
  // Campos do ciclo de vida: só no GED (ausentes no RED).
  // Versão da Temporalidade fixada no Documento — base dos vencimentos.
  readonly temporalidadeId?: string | null;
  readonly temporalidadeVersao?: number | null;
  readonly destinacao?: DestinacaoFinal | null;
  readonly fase?: DocumentFase;
  // Desde quando o Documento está na Fase atual.
  readonly faseDesde?: string;
  readonly vencimentoCorrente?: string | null;
  readonly vencimentoIntermediario?: string | null;
  readonly aptoTransferencia?: boolean;
  readonly aguardandoDestinacao?: boolean;
  // Só no RED: Ativo, ou Arquivado com o Dossiê/Arquivo encerrado.
  readonly situacao?: SituacaoDocumento;
  readonly arquivoNome!: string;
  readonly arquivoMimeType!: string;
  readonly arquivoTamanho!: number;
  readonly isActive!: boolean;
  readonly createdAt!: Date;
  readonly updatedAt!: Date;
  readonly destaque!: boolean;
  readonly exigeCadastro!: boolean;
  readonly departamentosAdicionais!: readonly DepartamentoAdicionalDto[];
  readonly acessoUsuarioIds!: string[];
  readonly exclusaoPendente!: ExclusaoPendenteResponse | null;

  constructor(input: DocumentResponseInput) {
    this.id = input.id;
    this.nome = input.nome;
    this.descricao = input.descricao;
    this.validade = toIsoDate(input.validade);
    this.vencido = estaVencido(this.validade);
    this.nivelAcesso = input.nivelAcesso;
    this.fundamento = input.fundamento;
    this.fundamentoTexto = input.fundamentoTexto;
    this.departamentoId = input.departamentoId;
    this.classeId = input.classeId;
    this.classe = input.classe;
    this.dossieId = input.dossieId;
    this.numeroProtocolo = input.numeroProtocolo;
    this.hashSha256 = input.hashSha256;
    this.dataDocumento = toIsoDateRequired(input.dataDocumento);
    this.origem = input.origem;
    this.tipoDocumentalId = input.tipoDocumentalId;
    this.tipoDocumental = input.tipoDocumental;
    this.interessadoNome = input.interessadoNome;
    this.interessadoDocumento = input.interessadoDocumento;
    const ciclo = input.cicloDeVida;
    if (ciclo !== null) {
      this.temporalidadeId = ciclo.temporalidadeId;
      this.temporalidadeVersao = ciclo.temporalidadeVersao;
      this.destinacao = ciclo.destinacao;
      this.fase = ciclo.fase;
      this.faseDesde = toIsoDateRequired(ciclo.faseDesde);
      this.vencimentoCorrente = toIsoDate(ciclo.vencimentoCorrente);
      this.vencimentoIntermediario = toIsoDate(ciclo.vencimentoIntermediario);
      this.aptoTransferencia = ciclo.aptoTransferencia;
      this.aguardandoDestinacao = ciclo.aguardandoDestinacao;
    }
    if (input.situacao !== null) {
      this.situacao = input.situacao;
    }
    this.arquivoNome = input.arquivoNome;
    this.arquivoMimeType = input.arquivoMimeType;
    this.arquivoTamanho = input.arquivoTamanho;
    this.isActive = input.isActive;
    this.createdAt = input.createdAt;
    this.updatedAt = input.updatedAt;
    this.destaque = input.destaque;
    this.exigeCadastro = input.exigeCadastro;
    this.departamentosAdicionais = input.departamentosAdicionais;
    this.acessoUsuarioIds = input.acessoUsuarioIds;
    this.exclusaoPendente = input.exclusaoPendente;
  }
}

function toIsoDate(value: Date | string | null): string | null {
  if (value === null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value;
}

function toIsoDateRequired(value: Date | string): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value;
}
