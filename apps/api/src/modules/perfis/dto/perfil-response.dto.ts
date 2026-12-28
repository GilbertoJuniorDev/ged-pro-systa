import type { CodigoPermissao, Escopo, PerfilDto } from '@ged/types';

export class PerfilResponseDto implements PerfilDto {
  readonly id: string;
  readonly nome: string;
  readonly escopo: Escopo;
  readonly descricao: string | null;
  readonly permissoes: readonly CodigoPermissao[];

  constructor(partial: PerfilDto) {
    this.id = partial.id;
    this.nome = partial.nome;
    this.escopo = partial.escopo;
    this.descricao = partial.descricao;
    this.permissoes = partial.permissoes;
  }
}
