import type { Perfil } from '@ged/database';
import type { CodigoPermissao, Escopo, PerfilDto } from '@ged/types';

export class PerfilResponseDto implements PerfilDto {
  readonly id: string;
  readonly nome: string;
  readonly escopo: Escopo;
  readonly descricao: string | null;
  readonly permissoes: readonly CodigoPermissao[];
  readonly pessoas: number;

  constructor(perfil: Perfil, pessoas: number) {
    this.id = perfil.id;
    this.nome = perfil.nome;
    this.escopo = perfil.escopo;
    this.descricao = perfil.descricao;
    this.permissoes = perfil.permissoes;
    this.pessoas = pessoas;
  }
}
