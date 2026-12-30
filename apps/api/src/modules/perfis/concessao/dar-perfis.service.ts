import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import { Department, Perfil, ROLE, User, UserDepartment } from '@ged/database';
import {
  ESCOPO,
  type ConcessaoDto,
  type Escopo,
  type FaltaPorPerfil,
  type ModoUso,
  type PerfilResumoDto,
  type PerfisDoUsuarioInput,
} from '@ged/types';
import { lerAcesso, type Acesso } from '../../acesso/acesso';
import { papelAntigo } from '../../acesso/ponte-modelo-antigo';
import { lerModoUso } from '../../modo-uso/ler-modo-uso';
import { nomesDasPermissoes, permissoesQueFaltam, type Alcance } from './regras-de-concessao';

/** Um perfil dado, trocado ou retirado. Sem `departamento`, é o da empresa. */
export interface MudancaDePerfil {
  readonly departamento: PerfilResumoDto | null;
  readonly anterior: PerfilResumoDto | null;
  readonly novo: PerfilResumoDto | null;
}

interface Troca {
  readonly departamentoId: string | null;
  readonly anteriorId: string | null;
  readonly novoId: string | null;
}

@Injectable()
export class DarPerfisService {
  /**
   * Deixa `alvo` com os perfis pedidos, ou recusa tudo. Chame dentro de
   * `MudancaDeContasService.executar`, que dá o `manager` e o `autor`.
   */
  async aplicar(
    manager: EntityManager,
    autor: Acesso,
    alvo: User,
    pedido: PerfisDoUsuarioInput,
  ): Promise<MudancaDePerfil[]> {
    const trocas = this.trocas(alvo, await manager.findBy(UserDepartment, { usuarioId: alvo.id }), pedido);
    if (trocas.length === 0) return [];
    if (alvo.id === autor.usuarioId) {
      throw new ForbiddenException('Ninguém altera os próprios perfis. Peça a outro Administrador.');
    }
    if (alvo.role === ROLE.SUPER_ADMIN) {
      throw new BadRequestException('O Super Admin não recebe perfis');
    }

    const perfis = await this.carregar(manager, Perfil, trocas.flatMap((t) => [t.anteriorId, t.novoId]));
    const departamentos = await this.carregar(manager, Department, trocas.map((t) => t.departamentoId));

    const modoUso = await lerModoUso(manager);
    const mudancas = trocas.map(({ departamentoId, anteriorId, novoId }): MudancaDePerfil => {
      const departamento = departamentoId === null ? null : departamentos.get(departamentoId);
      if (departamento === undefined) throw new BadRequestException('Departamento não encontrado');
      const novo = novoId === null ? null : perfis.get(novoId);
      const escopo: Escopo = departamento === null ? ESCOPO.EMPRESA : ESCOPO.DEPARTAMENTO;
      if (novo === undefined || (novo !== null && novo.escopo !== escopo)) {
        throw new BadRequestException('Perfil não encontrado');
      }
      const anterior = anteriorId === null ? null : (perfis.get(anteriorId) ?? null);
      if (novo && departamento?.isActive === false) {
        throw new BadRequestException(`O departamento ${departamento.nome} está inativo e não recebe perfis novos`);
      }
      for (const perfil of [anterior, novo]) {
        if (perfil) this.exigirPoderConceder(autor, perfil, departamento, modoUso);
      }
      const resumo = (item: Perfil | Department | null) => item && { id: item.id, nome: item.nome };
      return { departamento: resumo(departamento), anterior: resumo(anterior), novo: resumo(novo) };
    });

    await this.gravar(manager, alvo, trocas);
    return mudancas;
  }

  /** O que falta a `usuarioId` para conceder cada perfil, em cada lugar. */
  async concessao(manager: EntityManager, usuarioId: string): Promise<ConcessaoDto> {
    const autor = await lerAcesso(manager, usuarioId);
    if (!autor) throw new ForbiddenException('Acesso negado');
    const perfis = await manager.find(Perfil);
    const falta = (escopo: Escopo, alcance: Alcance): FaltaPorPerfil =>
      Object.fromEntries(
        perfis
          .filter((perfil) => perfil.escopo === escopo)
          .map((perfil) => [perfil.id, permissoesQueFaltam(autor, perfil.permissoes, alcance)] as const)
          .filter(([, faltam]) => faltam.length > 0),
      );
    return {
      empresa: falta(ESCOPO.EMPRESA, 'EMPRESA'),
      departamentos: Object.fromEntries(
        [...autor.departamentos.keys()].map((id) => [id, falta(ESCOPO.DEPARTAMENTO, { departamentoId: id })]),
      ),
      demaisDepartamentos: falta(ESCOPO.DEPARTAMENTO, 'TODOS_OS_DEPARTAMENTOS'),
    };
  }

  private exigirPoderConceder(
    autor: Acesso,
    perfil: Perfil,
    departamento: Department | null,
    modoUso: ModoUso,
  ): void {
    const alcance = departamento === null ? 'EMPRESA' : { departamentoId: departamento.id };
    const faltam = permissoesQueFaltam(autor, perfil.permissoes, alcance);
    if (faltam.length === 0) return;
    const onde = departamento === null ? '' : ` em ${departamento.nome}`;
    throw new ForbiddenException(
      `Você não pode dar nem retirar o perfil "${perfil.nome}"${onde}: não tem ${nomesDasPermissoes(faltam, modoUso)}.`,
    );
  }

  /** Só o que muda: um perfil reenviado como já está não é uma concessão. */
  private trocas(
    alvo: User,
    vinculos: readonly UserDepartment[],
    { perfilEmpresaId, departamentos }: PerfisDoUsuarioInput,
  ): Troca[] {
    const daEmpresa: Troca[] =
      perfilEmpresaId === undefined || perfilEmpresaId === alvo.perfilEmpresaId
        ? []
        : [{ departamentoId: null, anteriorId: alvo.perfilEmpresaId, novoId: perfilEmpresaId }];
    if (departamentos === undefined) return daEmpresa;

    const atuais = new Map(vinculos.map((v) => [v.departamentoId, v.perfilId]));
    const pedidos = new Map(departamentos.map((d) => [d.departamentoId, d.perfilId]));
    const retirados = [...atuais].filter(([id]) => !pedidos.has(id));
    const dados = [...pedidos].filter(([id, perfilId]) => atuais.get(id) !== perfilId);
    return [
      ...daEmpresa,
      ...retirados.map(([departamentoId, anteriorId]) => ({ departamentoId, anteriorId, novoId: null })),
      ...dados.map(([departamentoId, novoId]) => ({
        departamentoId,
        anteriorId: atuais.get(departamentoId) ?? null,
        novoId,
      })),
    ];
  }

  private async carregar<T extends Perfil | Department>(
    manager: EntityManager,
    entidade: new () => T,
    ids: readonly (string | null)[],
  ): Promise<ReadonlyMap<string, T>> {
    const itens = await manager.find<Perfil | Department>(entidade, {
      where: { id: In([...new Set(ids.filter((id) => id !== null))]) },
    });
    return new Map(itens.map((item) => [item.id, item as T]));
  }

  private async gravar(manager: EntityManager, alvo: User, trocas: readonly Troca[]): Promise<void> {
    for (const { departamentoId, anteriorId, novoId } of trocas) {
      if (departamentoId === null) {
        await manager.update(User, { id: alvo.id }, {
          perfilEmpresaId: novoId,
          role: papelAntigo({ role: alvo.role, perfilEmpresaId: novoId }),
        });
        continue;
      }
      const vinculo = { usuarioId: alvo.id, departamentoId };
      if (novoId === null) await manager.delete(UserDepartment, vinculo);
      else if (anteriorId === null) await manager.save(UserDepartment, { ...vinculo, perfilId: novoId });
      else await manager.update(UserDepartment, vinculo, { perfilId: novoId });
    }
  }
}
