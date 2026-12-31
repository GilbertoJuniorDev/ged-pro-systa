import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { User, type Department } from '@ged/database';
import {
  TIPO_ITEM,
  type ImpedimentoItem,
  type ItemGestaoDto,
  type ItemRef,
  type JwtPayload,
  type PaginaDeItens,
  type PermissaoDoDepartamento,
} from '@ged/types';
import { RECUSA_SO_LEITURA, temNoDepartamento, type Acesso } from '../../acesso/acesso';
import { ContaAtualService } from '../../acesso/conta-atual.service';
import { travarDepartamentos } from '../../acesso/departamento-de-destino';
import { nomeDoItem, type ItemDaGestao, type PrazoDoItem } from './item-da-gestao';
import {
  chaveDe,
  ITENS_DA_GESTAO_REPOSITORY,
  type ConsultaDeItens,
  type DocumentoNoRetrato,
  type IItensDaGestaoRepository,
} from './itens-da-gestao.repository';
import { exigirTodos, naoEncontrados, recusado, type ItemRecusado } from './recusa-do-lote';

/** O que uma tela mostra de um item, além do que é igual em todas. */
export interface NaTela {
  readonly prazo: PrazoDoItem;
  readonly impedimento: ImpedimentoItem | null;
}

export interface LoteTravado {
  readonly manager: EntityManager;
  /** Travados até o fim da transação, na ordem do pedido. */
  readonly itens: readonly ItemDaGestao[];
  readonly departamentos: ReadonlyMap<string, Department>;
  readonly acesso: Acesso;
  readonly quem: { readonly id: string; readonly nome: string };
}

interface PedidoDeLote {
  readonly refs: readonly ItemRef[];
  readonly permissao: PermissaoDoDepartamento;
  /** O do ato. Sem ele, cada item responde pelo seu. */
  readonly departamentoId?: string;
}

/** Lista e trava os itens da Gestão documental. O que cada ato exige deles fica no serviço do ato. */
@Injectable()
export class ItensDaGestaoService {
  constructor(
    @Inject(ITENS_DA_GESTAO_REPOSITORY) private readonly repository: IItensDaGestaoRepository,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly contaAtual: ContaAtualService,
  ) {}

  /** Só segue quem tem uma das permissões no departamento. */
  async exigirNoDepartamento(
    permissoes: readonly PermissaoDoDepartamento[],
    departamentoId: string,
    user: JwtPayload,
  ): Promise<Acesso> {
    const acesso = await this.contaAtual.acesso(user);
    if (!permissoes.some((permissao) => temNoDepartamento(acesso, permissao, departamentoId))) {
      throw new ForbiddenException('Você não tem permissão para isto neste departamento');
    }
    return acesso;
  }

  async listar(consulta: ConsultaDeItens, acesso: Acesso, naTela: (item: ItemDaGestao) => NaTela): Promise<PaginaDeItens> {
    const { itens, total, page, limit } = await this.repository.pagina(consulta, acesso);
    return { data: itens.map((item) => paraDto(item, naTela(item))), total, page, limit };
  }

  visiveisNoRetrato(documentos: readonly DocumentoNoRetrato[], departamentoId: string, acesso: Acesso): Promise<ReadonlySet<string>> {
    return this.repository.visiveisNoRetrato(documentos, departamentoId, acesso);
  }

  /** Trava os itens, confere que a pessoa pode agir em todos e grava. Falhou um, nada fica. */
  async emLote<T>({ refs, permissao, departamentoId }: PedidoDeLote, user: JwtPayload, gravar: (lote: LoteTravado) => Promise<T>): Promise<T> {
    const pedidos = [...new Map(refs.map((ref) => [chaveDe(ref), ref])).values()];
    if (pedidos.length === 0) throw new BadRequestException('Selecione ao menos um item');
    const acesso = await this.contaAtual.acesso(user);
    return this.dataSource.transaction(async (manager) => {
      const departamentos = await travarDepartamentos(
        manager,
        departamentoId === undefined ? await departamentosDe(manager, pedidos) : [departamentoId],
      );
      await this.repository.travar(manager, pedidos);
      const itens = await this.repository.carregar(manager, pedidos, acesso);
      const recusa = (item: ItemDaGestao): ItemRecusado[] => {
        const dono = item.departamentoId === null ? undefined : departamentos.get(item.departamentoId);
        if (!dono) return [recusado(item, 'CONFLITO', `${nomeDoItem(item)} não é deste departamento`)];
        if (!dono.isActive) return [recusado(item, 'PROIBIDO', RECUSA_SO_LEITURA)];
        return temNoDepartamento(acesso, permissao, dono.id)
          ? []
          : [recusado(item, 'PROIBIDO', `Você não tem permissão para agir neste item: “${item.nome}”`)];
      };
      exigirTodos([...naoEncontrados(pedidos, itens), ...itens.flatMap(recusa)]);
      const { name } = await manager.findOneOrFail(User, { where: { id: acesso.usuarioId } });
      return gravar({ manager, itens, departamentos, acesso, quem: { id: acesso.usuarioId, nome: name } });
    });
  }
}

async function departamentosDe(manager: EntityManager, refs: readonly ItemRef[]): Promise<string[]> {
  const ids = (procurado: ItemRef['tipo']) => refs.flatMap(({ tipo, id }) => (tipo === procurado ? [id] : []));
  const linhas: { departamento_id: string | null }[] = await manager.query(
    `SELECT departamento_id FROM dossies WHERE id = ANY($1)
     UNION SELECT departamento_id FROM documents WHERE id = ANY($2)`,
    [ids(TIPO_ITEM.DOSSIE), ids(TIPO_ITEM.DOCUMENTO)],
  );
  return linhas.flatMap(({ departamento_id }) => (departamento_id === null ? [] : [departamento_id]));
}

function paraDto(item: ItemDaGestao, { prazo, impedimento }: NaTela): ItemGestaoDto {
  const { avaliacao } = item;
  return {
    tipo: item.tipo,
    id: item.id,
    nome: item.nome,
    numeroProtocolo: item.numeroProtocolo,
    documentos: item.documentos.filter(({ id }) => item.visiveis.has(id)).length,
    regra: prazo.regra,
    pendencia: prazo.pendencia,
    avaliacao: avaliacao && {
      decisao: avaliacao.decisao,
      justificativa: avaliacao.justificativa,
      prorrogadoAte: avaliacao.prorrogadoAte,
      decididoPorNome: avaliacao.decididoPorNome,
      decididoEm: avaliacao.decididoEm.toISOString(),
    },
    localizacao: item.localizacao,
    impedimento,
  };
}
