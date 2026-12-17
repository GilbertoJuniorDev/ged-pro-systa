import type { DossieStatus, NivelAcesso } from '@ged/database';

// Colunas `date` chegam como 'YYYY-MM-DD'; recém-atribuídas em memória, como Date.
type DataCalendario = Date | string;

type DossieResponseInput = Omit<
  DossieResponseDto,
  'temporalidadeId' | 'dataAbertura' | 'dataEncerramento'
> & {
  readonly temporalidadeId: string | null;
  readonly dataAbertura: DataCalendario;
  readonly dataEncerramento: DataCalendario | null;
};

export class DossieResponseDto {
  readonly id!: string;
  readonly nome!: string;
  readonly descricao!: string | null;
  // Muda só por encerrar/reabrir.
  readonly status!: DossieStatus;
  readonly dataAbertura!: string;
  // Encerramento: inicia a contagem por ENCERRAMENTO_DOSSIE; nula enquanto aberto.
  readonly dataEncerramento!: string | null;
  readonly departamentoId!: string;
  readonly arquivoId!: string | null;
  readonly classeId!: string | null;
  // Versão da Temporalidade fixada no encerramento; nula enquanto aberto. Só no GED: no
  // RED a resposta omite a Temporalidade.
  readonly temporalidadeId?: string | null;
  readonly nivelAcesso!: NivelAcesso;
  readonly interessadoNome!: string | null;
  // CPF/CNPJ só com dígitos.
  readonly interessadoDocumento!: string | null;
  readonly documentsCount!: number;
  readonly createdAt!: Date;
  readonly updatedAt!: Date;

  // Copia só os campos do contrato: o controller passa a entidade inteira (com relações).
  constructor(partial: DossieResponseInput, exibirCicloDeVida = true) {
    this.id = partial.id;
    this.nome = partial.nome;
    this.descricao = partial.descricao;
    this.status = partial.status;
    this.dataAbertura = toIsoDate(partial.dataAbertura);
    this.dataEncerramento =
      partial.dataEncerramento === null ? null : toIsoDate(partial.dataEncerramento);
    this.departamentoId = partial.departamentoId;
    this.arquivoId = partial.arquivoId;
    this.classeId = partial.classeId;
    if (exibirCicloDeVida) {
      this.temporalidadeId = partial.temporalidadeId;
    }
    this.nivelAcesso = partial.nivelAcesso;
    this.interessadoNome = partial.interessadoNome;
    this.interessadoDocumento = partial.interessadoDocumento;
    this.documentsCount = partial.documentsCount;
    this.createdAt = partial.createdAt;
    this.updatedAt = partial.updatedAt;
  }
}

function toIsoDate(value: DataCalendario): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}
