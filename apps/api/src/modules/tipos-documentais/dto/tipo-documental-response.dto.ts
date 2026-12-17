export class TipoDocumentalResponseDto {
  readonly id!: string;
  readonly nome!: string;
  readonly descricao!: string | null;
  readonly isActive!: boolean;
  readonly createdAt!: Date;
  readonly updatedAt!: Date;

  constructor(partial: TipoDocumentalResponseDto) {
    this.id = partial.id;
    this.nome = partial.nome;
    this.descricao = partial.descricao;
    this.isActive = partial.isActive;
    this.createdAt = partial.createdAt;
    this.updatedAt = partial.updatedAt;
  }
}
