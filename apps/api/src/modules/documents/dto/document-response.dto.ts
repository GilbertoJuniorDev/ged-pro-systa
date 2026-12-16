import type { NivelAcesso, DocumentFase, OrigemDocumento } from '@ged/database';

export interface ClasseResumo {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
}

// Input shape for the DTO. Postgres `date` columns (validade, dataDocumento, faseCorrenteDesde,
// faseIntermediarioDesde) arrive from TypeORM as 'YYYY-MM-DD' strings, but are Date objects
// when just set in memory; the derived vencimento* fields come in as Date from calcularCicloDeVida.
// Accept both and normalize to 'YYYY-MM-DD' in the constructor. `timestamp` columns
// (createdAt/updatedAt) stay as Date and serialize to full ISO — the correct shape for them.
interface DocumentResponseInput {
  id: string;
  nome: string;
  descricao: string | null;
  validade: Date | string | null;
  nivelAcesso: NivelAcesso;
  departamentoId: string | null;
  classeId: string | null;
  classe: ClasseResumo | null;
  temporalidadeId: string | null;
  temporalidadeVersao: number | null;
  dossieId: string | null;
  numeroProtocolo: string;
  hashSha256: string | null;
  dataDocumento: Date | string;
  origem: OrigemDocumento | null;
  interessadoNome: string | null;
  interessadoDocumento: string | null;
  fase: DocumentFase;
  faseCorrenteDesde: Date | string;
  faseIntermediarioDesde: Date | string | null;
  arquivoNome: string;
  arquivoMimeType: string;
  arquivoTamanho: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  vencimentoCorrente: Date | string | null;
  vencimentoIntermediario: Date | string | null;
  elegivelTransferencia: boolean;
  destaque: boolean;
  exigeCadastro: boolean;
  acessoDepartamentoIds: string[];
  acessoUsuarioIds: string[];
}

export class DocumentResponseDto {
  readonly id!: string;
  readonly nome!: string;
  readonly descricao!: string | null;
  readonly validade!: string | null;
  readonly nivelAcesso!: NivelAcesso;
  readonly departamentoId!: string | null;
  // Classe própria (documento avulso) ou, para documento em Dossiê, a Classe do Dossiê.
  readonly classeId!: string | null;
  readonly classe!: ClasseResumo | null;
  // Versão da Temporalidade fixada no Documento — base dos vencimentos.
  readonly temporalidadeId!: string | null;
  readonly temporalidadeVersao!: number | null;
  readonly dossieId!: string | null;
  // AAAA/NNNNNN, dado ao Protocolar.
  readonly numeroProtocolo!: string;
  // SHA-256 (hex) do Conteúdo; nulo só em documento antigo ainda sem backfill.
  readonly hashSha256!: string | null;
  readonly dataDocumento!: string;
  // Nula em documento antigo ("não informado").
  readonly origem!: OrigemDocumento | null;
  readonly interessadoNome!: string | null;
  readonly interessadoDocumento!: string | null;
  readonly fase!: DocumentFase;
  readonly faseCorrenteDesde!: string;
  readonly faseIntermediarioDesde!: string | null;
  readonly arquivoNome!: string;
  readonly arquivoMimeType!: string;
  readonly arquivoTamanho!: number;
  readonly isActive!: boolean;
  readonly createdAt!: Date;
  readonly updatedAt!: Date;
  readonly vencimentoCorrente!: string | null;
  readonly vencimentoIntermediario!: string | null;
  readonly elegivelTransferencia!: boolean;
  readonly destaque!: boolean;
  readonly exigeCadastro!: boolean;
  readonly acessoDepartamentoIds!: string[];
  readonly acessoUsuarioIds!: string[];

  constructor(input: DocumentResponseInput) {
    this.id = input.id;
    this.nome = input.nome;
    this.descricao = input.descricao;
    this.validade = toIsoDate(input.validade);
    this.nivelAcesso = input.nivelAcesso;
    this.departamentoId = input.departamentoId;
    this.classeId = input.classeId;
    this.classe = input.classe;
    this.temporalidadeId = input.temporalidadeId;
    this.temporalidadeVersao = input.temporalidadeVersao;
    this.dossieId = input.dossieId;
    this.numeroProtocolo = input.numeroProtocolo;
    this.hashSha256 = input.hashSha256;
    this.dataDocumento = toIsoDateRequired(input.dataDocumento);
    this.origem = input.origem;
    this.interessadoNome = input.interessadoNome;
    this.interessadoDocumento = input.interessadoDocumento;
    this.fase = input.fase;
    this.faseCorrenteDesde = toIsoDateRequired(input.faseCorrenteDesde);
    this.faseIntermediarioDesde = toIsoDate(input.faseIntermediarioDesde);
    this.arquivoNome = input.arquivoNome;
    this.arquivoMimeType = input.arquivoMimeType;
    this.arquivoTamanho = input.arquivoTamanho;
    this.isActive = input.isActive;
    this.createdAt = input.createdAt;
    this.updatedAt = input.updatedAt;
    this.vencimentoCorrente = toIsoDate(input.vencimentoCorrente);
    this.vencimentoIntermediario = toIsoDate(input.vencimentoIntermediario);
    this.elegivelTransferencia = input.elegivelTransferencia;
    this.destaque = input.destaque;
    this.exigeCadastro = input.exigeCadastro;
    this.acessoDepartamentoIds = input.acessoDepartamentoIds;
    this.acessoUsuarioIds = input.acessoUsuarioIds;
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
