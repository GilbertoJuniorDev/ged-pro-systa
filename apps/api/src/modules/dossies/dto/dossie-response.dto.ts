import type { AcaoNoDossie } from '@ged/types';
import type { Arquivo, DossieStatus, NivelAcesso } from '@ged/database';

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
  // Só na lista; nulo também quando o usuário não pode abrir o Arquivo.
  readonly arquivo?: Pick<Arquivo, 'id' | 'codigo' | 'nome' | 'status'> | null;
  readonly classeId!: string | null;
  // Versão da Temporalidade fixada no encerramento; nula enquanto aberto. Só no GED: no
  // RED a resposta omite a Temporalidade.
  readonly temporalidadeId?: string | null;
  readonly nivelAcesso!: NivelAcesso;
  readonly interessadoNome!: string | null;
  // CPF/CNPJ só com dígitos.
  readonly interessadoDocumento!: string | null;
  readonly documentsCount!: number;
  // O que quem pediu pode fazer nele.
  readonly acoes!: readonly AcaoNoDossie[];
  readonly departamentoInativo?: boolean;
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
    if (partial.arquivo !== undefined) {
      const { arquivo } = partial;
      this.arquivo = arquivo && { id: arquivo.id, codigo: arquivo.codigo, nome: arquivo.nome, status: arquivo.status };
    }
    this.classeId = partial.classeId;
    if (exibirCicloDeVida) {
      this.temporalidadeId = partial.temporalidadeId;
    }
    this.nivelAcesso = partial.nivelAcesso;
    this.interessadoNome = partial.interessadoNome;
    this.interessadoDocumento = partial.interessadoDocumento;
    this.documentsCount = partial.documentsCount;
    this.acoes = partial.acoes;
    if (partial.departamentoInativo !== undefined) this.departamentoInativo = partial.departamentoInativo;
    this.createdAt = partial.createdAt;
    this.updatedAt = partial.updatedAt;
  }
}

function toIsoDate(value: DataCalendario): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}
