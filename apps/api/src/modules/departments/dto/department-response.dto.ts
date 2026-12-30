import type { DepartmentColor, DepartmentIcon, ResponsavelDoDepartamentoDto } from '@ged/types';

export class DepartmentResponseDto {
  readonly id!: string;
  readonly nome!: string;
  readonly sigla!: string;
  readonly descricao!: string | null;
  readonly icone!: DepartmentIcon | null;
  readonly cor!: DepartmentColor | null;
  readonly isActive!: boolean;
  readonly responsavel!: ResponsavelDoDepartamentoDto | null;
  readonly createdAt!: Date;
  readonly updatedAt!: Date;

  constructor(partial: DepartmentResponseDto) {
    Object.assign(this, partial);
  }
}

/** Item da listagem: soma as contagens. */
export class DepartmentListItemResponseDto extends DepartmentResponseDto {
  readonly usuariosCount!: number;
  readonly documentosCount!: number;
  readonly siglaBloqueada!: boolean;

  constructor(partial: DepartmentListItemResponseDto) {
    super(partial);
    // Os campos desta classe nascem depois do `super`, que os deixaria vazios.
    Object.assign(this, partial);
  }
}
