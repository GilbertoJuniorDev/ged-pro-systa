import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, type EntityManager } from 'typeorm';
import { Perfil, User } from '@ged/database';
import { ESCOPO } from '@ged/types';
import { lerAcesso, temNaEmpresa, type Acesso } from '../../acesso/acesso';

const TRAVA = 'mudanca-de-contas';

/**
 * Toda mudança em quem pode o quê (dar ou alterar perfil, desativar, excluir) corre por aqui, uma de cada
 * vez. Dentro da trava, relê quem age, que pode ter acabado de perder o perfil, e desfaz a mudança
 * que deixaria a empresa sem Administrador ativo.
 */
@Injectable()
export class MudancaDeContasService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async executar<T>(
    autorId: string,
    acao: (manager: EntityManager, autor: Acesso) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      // Primeira instrução: as leituras seguintes já veem o que o pedido anterior gravou.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [TRAVA]);
      const autor = await lerAcesso(manager, autorId);
      if (!autor?.ativo || !temNaEmpresa(autor, 'GERENCIAR_USUARIOS_PERFIS')) {
        throw new ForbiddenException('Você não tem permissão para gerenciar usuários e perfis');
      }
      const havia = await this.haAdministradorAtivo(manager);
      const resultado = await acao(manager, autor);
      if (havia && !(await this.haAdministradorAtivo(manager))) {
        throw new ConflictException(
          'É preciso restar ao menos um Administrador ativo, que gerencie usuários e perfis. Dê essa permissão a outra pessoa antes.',
        );
      }
      return resultado;
    });
  }

  /**
   * Quem já pode entrar e gerenciar usuários e perfis pelo perfil da empresa. Convite pendente não conta,
   * nem o Super Admin.
   */
  private async haAdministradorAtivo(manager: EntityManager): Promise<boolean> {
    const daEmpresa = await manager.findBy(Perfil, { escopo: ESCOPO.EMPRESA });
    const administram = daEmpresa.filter((p) => p.permissoes.includes('GERENCIAR_USUARIOS_PERFIS'));
    return manager.existsBy(User, {
      isActive: true,
      convitePendente: false,
      perfilEmpresaId: In(administram.map(({ id }) => id)),
    });
  }
}
