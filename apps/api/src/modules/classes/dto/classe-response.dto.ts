export class ClasseResponseDto {
  readonly id!: string;
  readonly codigo!: string;
  readonly nome!: string;
  readonly descricao!: string | null;
  readonly isActive!: boolean;
  readonly classeMaeId!: string | null;
  readonly departamentoIds!: readonly string[];
  // Só Classe folha recebe Dossiês/Documentos e tem Temporalidade.
  readonly folha!: boolean;
  readonly createdAt!: Date;
  readonly updatedAt!: Date;

  constructor(partial: ClasseResponseDto) {
    Object.assign(this, partial);
  }
}
