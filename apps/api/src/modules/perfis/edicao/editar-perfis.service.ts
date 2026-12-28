import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Perfil } from '@ged/database';
import {
  ESCOPO,
  PERMISSOES,
  type AlterarPerfilInput,
  type CodigoPermissao,
  type CriarPerfilInput,
  type EdicaoDePerfisDto,
  type Escopo,
  type ImpedimentoDeEdicao,
} from '@ged/types';
import { lerAcesso, type Acesso } from '../../acesso/acesso';
import { lerModoUso } from '../../modo-uso/ler-modo-uso';
import { MudancaDeContasService } from '../concessao/mudanca-de-contas.service';
import {
  alcanceDeEdicao,
  impedimentoDeEdicao,
  nomesDasPermissoes,
  permissoesQueFaltam,
} from '../concessao/regras-de-concessao';
import { pessoasPorPerfil } from '../pessoas-por-perfil';
import { permissoesDoPerfil } from './permissoes-do-perfil';

type DadosDoPerfil = Pick<Perfil, 'nome' | 'escopo' | 'descricao' | 'permissoes'>;

/** O perfil antes e depois, para a Auditoria. */
export interface AlteracaoDePerfil {
  readonly antes: Perfil;
  readonly depois: Perfil;
}

/**
 * Criar, alterar e remover perfis muda o que várias pessoas podem de uma vez: corre pela mesma fila de
 * dar perfis, que também garante que reste um Administrador ativo.
 */
@Injectable()
export class EditarPerfisService {
  constructor(private readonly mudancaDeContas: MudancaDeContasService) {}

  criar(autorId: string, { nome, escopo, descricao, permissoes }: CriarPerfilInput): Promise<Perfil> {
    return this.mudancaDeContas.executar(autorId, async (manager, autor) => {
      const dados: DadosDoPerfil = {
        nome,
        escopo,
        descricao: descricao ?? null,
        permissoes: permissoesDoPerfil({
          escopo, modoUso: await lerModoUso(manager), atuais: [], pedidas: permissoes,
        }),
      };
      await this.exigirTer(manager, autor, dados);
      await this.exigirNomeLivre(manager, dados);
      return manager.save(Perfil, dados);
    });
  }

  alterar(autorId: string, id: string, pedido: AlterarPerfilInput): Promise<AlteracaoDePerfil> {
    return this.mudancaDeContas.executar(autorId, async (manager, autor) => {
      const antes = await this.exigirPoderEditar(manager, autor, id);
      const dados: DadosDoPerfil = {
        nome: pedido.nome ?? antes.nome,
        escopo: antes.escopo,
        descricao: pedido.descricao === undefined ? antes.descricao : pedido.descricao,
        permissoes: permissoesDoPerfil({
          escopo: antes.escopo,
          modoUso: await lerModoUso(manager),
          atuais: antes.permissoes,
          pedidas: pedido.permissoes ?? antes.permissoes,
        }),
      };
      await this.exigirTer(manager, autor, dados);
      await this.exigirNomeLivre(manager, dados, antes.id);
      await manager.update(Perfil, { id: antes.id }, dados);
      return { antes, depois: { ...antes, ...dados } };
    });
  }

  /** Devolve o perfil removido. */
  remover(autorId: string, id: string): Promise<Perfil> {
    return this.mudancaDeContas.executar(autorId, async (manager, autor) => {
      const perfil = await this.exigirPoderEditar(manager, autor, id);
      const pessoas = (await pessoasPorPerfil(manager)).get(perfil.id) ?? 0;
      if (pessoas > 0) {
        const [quem, elas] = pessoas === 1 ? ['1 pessoa tem', 'ela'] : [`${pessoas} pessoas têm`, 'elas'];
        throw new ConflictException(
          `${quem} o perfil "${perfil.nome}". Dê outro perfil a ${elas} antes de removê-lo.`,
        );
      }
      await manager.delete(Perfil, { id: perfil.id });
      return perfil;
    });
  }

  /** O que a pessoa pode mudar, para a tela desabilitar o resto e dizer por quê. */
  async edicao(manager: EntityManager, usuarioId: string): Promise<EdicaoDePerfisDto> {
    const autor = await lerAcesso(manager, usuarioId);
    if (!autor) throw new ForbiddenException('Acesso negado');
    const perfis = await manager.find(Perfil);
    return {
      impedimentos: Object.fromEntries(
        perfis.flatMap((perfil): [string, ImpedimentoDeEdicao][] => {
          const impedimento = impedimentoDeEdicao(autor, perfil);
          return impedimento ? [[perfil.id, impedimento]] : [];
        }),
      ),
      permissoesQueFaltam: PERMISSOES.filter(({ codigo, escopo }) => this.faltam(autor, escopo, [codigo]).length > 0).map(
        ({ codigo }) => codigo,
      ),
    };
  }

  private faltam(autor: Acesso, escopo: Escopo, permissoes: readonly CodigoPermissao[]): CodigoPermissao[] {
    return permissoesQueFaltam(autor, permissoes, alcanceDeEdicao(escopo));
  }

  private async exigirPoderEditar(manager: EntityManager, autor: Acesso, id: string): Promise<Perfil> {
    const perfil = await manager.findOneBy(Perfil, { id });
    if (!perfil) throw new NotFoundException('Perfil não encontrado');
    switch (impedimentoDeEdicao(autor, perfil)) {
      case 'SO_SUPER_ADMIN':
        throw new ForbiddenException(`Só o Super Admin altera ou remove o perfil "${perfil.nome}".`);
      case 'PERFIL_PROPRIO':
        throw new ForbiddenException(
          `Ninguém altera nem remove um perfil que tem, e você tem "${perfil.nome}". Peça a outra pessoa.`,
        );
      case 'FALTAM_PERMISSOES': {
        const nomes = await this.nomesDasQueFaltam(manager, autor, perfil);
        const onde = perfil.escopo === ESCOPO.DEPARTAMENTO ? ', em todos os departamentos,' : '';
        throw new ForbiddenException(
          `Você não pode alterar nem remover o perfil "${perfil.nome}": não tem${onde} ${nomes}.`,
        );
      }
      case null:
        return perfil;
    }
  }

  /** Vale para o perfil como ele vai ficar. */
  private async exigirTer(manager: EntityManager, autor: Acesso, dados: DadosDoPerfil): Promise<void> {
    if (this.faltam(autor, dados.escopo, dados.permissoes).length === 0) return;
    const nomes = await this.nomesDasQueFaltam(manager, autor, dados);
    const onde = dados.escopo === ESCOPO.DEPARTAMENTO ? ', em todos os departamentos,' : '';
    throw new ForbiddenException(`Só se põe em um perfil o que se tem. Você não tem${onde} ${nomes}.`);
  }

  private async nomesDasQueFaltam(
    manager: EntityManager,
    autor: Acesso,
    { escopo, permissoes }: Pick<Perfil, 'escopo' | 'permissoes'>,
  ): Promise<string> {
    return nomesDasPermissoes(this.faltam(autor, escopo, permissoes), await lerModoUso(manager));
  }

  // Dentro da fila ninguém mais grava perfis: não há corrida com o índice único do banco.
  private async exigirNomeLivre(manager: EntityManager, { nome, escopo }: DadosDoPerfil, id?: string): Promise<void> {
    const mesmoNome = (await manager.findBy(Perfil, { escopo })).find(
      (outro) => outro.id !== id && outro.nome.toLowerCase() === nome.toLowerCase(),
    );
    if (!mesmoNome) return;
    const tipo = escopo === ESCOPO.EMPRESA ? 'da empresa' : 'do departamento';
    throw new ConflictException(`Já existe um perfil ${tipo} com o nome "${mesmoNome.nome}".`);
  }
}
