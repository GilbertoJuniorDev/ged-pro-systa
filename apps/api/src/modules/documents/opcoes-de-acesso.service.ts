import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Department, User, UserDepartment } from '@ged/database';
import type { JwtPayload, OpcoesDeAcessoDto } from '@ged/types';
import { abreSigilososPeloPerfil, podeNoDestino } from '../acesso/acesso-ao-documento';
import { ContaAtualService } from '../acesso/conta-atual.service';

/**
 * O que escolher ao mudar o Nível de acesso. Só para quem pode mudá-lo: a lista de usuários e a de
 * departamentos do cadastro pedem permissões da empresa, que essa pessoa pode não ter.
 */
@Injectable()
export class OpcoesDeAcessoService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly contaAtual: ContaAtualService,
  ) {}

  async opcoes(departamentoId: string | null, user: JwtPayload): Promise<OpcoesDeAcessoDto> {
    if (!podeNoDestino(await this.contaAtual.acesso(user), 'GERENCIAR_NIVEL_ACESSO', departamentoId)) {
      throw new ForbiddenException('Você não tem permissão para gerenciar o nível de acesso neste departamento');
    }
    const { manager } = this.dataSource;
    const [departamentos, pessoas, vinculos] = await Promise.all([
      manager.find(Department, { where: { isActive: true } }),
      manager.find(User, { where: { isActive: true } }),
      departamentoId === null
        ? []
        : manager.find(UserDepartment, { where: { departamentoId }, relations: { perfil: true, usuario: true } }),
    ]);
    return {
      departamentos: departamentos.map(({ id, nome }) => ({ id, nome })).sort(porNome),
      // Como na lista de usuários, o Super Admin só aparece para outro.
      pessoas: pessoas.filter(({ superAdmin }) => user.superAdmin || !superAdmin).map(({ id, name, email }) => ({ id, nome: name, email })).sort(porNome),
      abremSigilosos: vinculos
        .filter(({ usuario, perfil }) => usuario.isActive && abreSigilososPeloPerfil(perfil))
        .map(({ usuario }) => ({ id: usuario.id, nome: usuario.name }))
        .sort(porNome),
    };
  }
}

const porNome = (a: { readonly nome: string }, b: { readonly nome: string }): number =>
  a.nome.localeCompare(b.nome, 'pt-BR');
