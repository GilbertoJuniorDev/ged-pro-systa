import type { NivelAcesso } from '@ged/database';

type DossieResponseInput = Omit<DossieResponseDto, 'temporalidadeId'> & {
  readonly temporalidadeId: string | null;
};

export class DossieResponseDto {
  readonly id!: string;
  readonly nome!: string;
  readonly descricao!: string | null;
  readonly isActive!: boolean;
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
    this.isActive = partial.isActive;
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
