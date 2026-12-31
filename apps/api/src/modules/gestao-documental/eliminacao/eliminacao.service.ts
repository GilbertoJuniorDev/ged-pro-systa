import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, type EntityManager } from 'typeorm';
import {
  Arquivo, Company, ListagemDocumento, ListagemEliminacao, ListagemItem, SUPORTE_ARQUIVO, User, type NivelAcesso,
} from '@ged/database';
import {
  IMPEDIMENTO_ITEM,
  STATUS_LISTAGEM,
  type AcaoNaListagem,
  type AuditAction,
  type JwtPayload,
  type ListagemDto,
  type ListagemResumoDto,
  type MontarListagemInput,
  type PaginaDeItens,
  type PaginatedResult,
  type PermissaoDoDepartamento,
  type RecusarListagemInput,
} from '@ged/types';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { RECUSA_SO_LEITURA, temNoDepartamento, type Acesso } from '../../acesso/acesso';
import { ContaAtualService } from '../../acesso/conta-atual.service';
import { travarDepartamentos } from '../../acesso/departamento-de-destino';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { ConfiguracaoDaAvaliacaoService } from '../../company/avaliacao/configuracao-da-avaliacao.service';
import { toIsoDate } from '../../documents/documents.service';
import type { PdfPronto } from '../atos/atos.service';
import { nomeDoItem, prazoDeGuarda, temOculto, type ItemDaGestao } from '../itens/item-da-gestao';
import { ItensDaGestaoService } from '../itens/itens-da-gestao.service';
import { exigirTodos, recusado, type ItemRecusado } from '../itens/recusa-do-lote';
import { NumeracaoRepository, numeroPorExtenso } from '../numeracao.repository';
import type { OrigemDoPedido } from '../origem-do-pedido';
import { ACESSO_RESTRITO } from '../pdf/gerar-pdf';
import { acoesPara, itemVisivel, recusaDeEliminar, recusaDoEstado, REGRAS_DA_ACAO } from './listagem';
import { pdfDaListagem, type PecaDaListagem } from './pdf-da-listagem';

export interface PaginaDaEliminacao {
  readonly departamentoId: string;
  readonly page?: number;
  readonly limit?: number;
}

/** A Listagem travada até o fim da transação, numa situação que aceita a ação desta pessoa. */
export interface ListagemTravada {
  readonly manager: EntityManager;
  readonly listagem: ListagemEliminacao;
  readonly acesso: Acesso;
  readonly quem: { readonly id: string; readonly nome: string };
  readonly agora: Date;
}

type AcaoDaListagem = Extract<AuditAction, `${string}_LISTAGEM` | 'PUBLICAR_EDITAL'>;

const QUEM_CONSULTA: readonly PermissaoDoDepartamento[] = ['MONTAR_ELIMINACAO', 'APROVAR_ELIMINACAO'];
const RECUSA_DE_QUEM_MONTOU = 'Quem montou a Listagem não pode aprová-la, recusá-la nem executá-la';
const RECUSA_SEM_ACESSO = 'A Listagem guarda itens a que você não tem acesso. Outra pessoa, com acesso a todos, precisa fazer isto';

/** Eliminação (EL-01 a EL-06): montar a Listagem, decidir sobre ela, publicar o Edital e cancelar. */
@Injectable()
export class EliminacaoService {
  constructor(
    private readonly itens: ItensDaGestaoService,
    private readonly numeracao: NumeracaoRepository,
    private readonly configuracao: ConfiguracaoDaAvaliacaoService,
    private readonly contaAtual: ContaAtualService,
    private readonly auditLogsService: AuditLogsService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  /** O que pode entrar em uma Listagem. */
  async listarItens(consulta: PaginaDaEliminacao, user: JwtPayload): Promise<PaginaDeItens> {
    const acesso = await this.itens.exigirNoDepartamento(['MONTAR_ELIMINACAO'], consulta.departamentoId, user);
    const agora = new Date();
    return this.itens.listar({ ...consulta, recorte: 'PARA_LISTAGEM' }, acesso, (item) => ({
      prazo: prazoDeGuarda(item, agora),
      impedimento: temOculto(item) ? IMPEDIMENTO_ITEM.GUARDA_ITENS_SEM_ACESSO : null,
    }));
  }

  async montar({ departamentoId, itens: refs }: MontarListagemInput, user: JwtPayload, origem: OrigemDoPedido): Promise<ListagemDto> {
    const { listagem, itens } = await this.itens.emLote(
      { refs, permissao: 'MONTAR_ELIMINACAO', departamentoId },
      user,
      async ({ manager, itens, departamentos, quem }) => {
        const agora = new Date();
        exigirTodos(itens.flatMap((item) => recusaDaMontagem(item, agora)));
        const empresa = await manager.findOne(Company, { where: {} });
        const listagem = await manager.save(ListagemEliminacao, {
          ...(await this.numeracao.proximo(manager, 'ELIMINACAO', agora)),
          status: STATUS_LISTAGEM.MONTADA,
          departamentoId,
          departamentoNome: departamentos.get(departamentoId)?.nome ?? '',
          empresaNome: empresa?.razaoSocial ?? null,
          empresaCnpj: empresa?.cnpj ?? null,
          montadaPor: quem.id,
          montadaPorNome: quem.nome,
          montadaEm: agora,
        });
        await this.copiar(manager, listagem.id, itens, agora);
        return { listagem, itens };
      },
    );
    this.auditar('MONTAR_LISTAGEM', listagem, user, origem, {
      itens: itens.length, documentos: itens.reduce((total, { documentos }) => total + documentos.length, 0),
    });
    return this.detalhe(listagem.id, user);
  }

  async listar({ departamentoId, page = 1, limit = 20 }: PaginaDaEliminacao, user: JwtPayload): Promise<PaginatedResult<ListagemResumoDto>> {
    const acesso = await this.itens.exigirNoDepartamento(QUEM_CONSULTA, departamentoId, user);
    const { manager } = this.dataSource;
    const [listagens, total] = await manager.findAndCount(ListagemEliminacao, {
      where: { departamentoId },
      order: { ano: 'DESC', sequencia: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    // Só o que a contagem usa: uma página pode somar milhares de Documentos.
    const linhas: { listagem_id: string; item_id: string; document_id: string; nivel_acesso: NivelAcesso }[] = await manager.query(
      `SELECT li.listagem_id, li.id AS item_id, ld.document_id, ld.nivel_acesso
       FROM listagem_itens li JOIN listagem_documentos ld ON ld.listagem_item_id = li.id
       WHERE li.listagem_id = ANY($1)`,
      [listagens.map(({ id }) => id)],
    );
    const visiveis = await this.itens.visiveisNoRetrato(
      linhas.map(({ document_id, nivel_acesso }) => ({ id: document_id, nivelAcesso: nivel_acesso })), departamentoId, acesso,
    );
    return {
      data: listagens.map((listagem) => {
        const dela = linhas.filter(({ listagem_id }) => listagem_id === listagem.id);
        return paraResumo(listagem, {
          itens: new Set(dela.map(({ item_id }) => item_id)).size,
          documentos: dela.filter(({ document_id }) => visiveis.has(document_id)).length,
        });
      }),
      total,
      page,
      limit,
    };
  }

  async detalhe(id: string, user: JwtPayload): Promise<ListagemDto> {
    const { listagem, acesso, visiveis } = await this.consultar(id, user);
    const { editalObrigatorio } = await this.configuracao.ler();
    const itens = porOrdem(listagem).map((item) => {
      const { documentos, oculto, dataInicial, dataFinal } = itemVisivel(item, visiveis);
      return {
        tipo: item.itemTipo,
        id: item.itemId,
        nome: oculto ? ACESSO_RESTRITO : item.nome,
        classe: oculto ? '—' : item.classe,
        dataInicial,
        dataFinal,
        documentos: documentos.length,
        temSuporteFisico: !oculto && item.temSuporteFisico,
        metodoDescarte: oculto ? null : item.metodoDescarte,
      };
    });
    return {
      ...paraResumo(listagem, { itens: itens.length, documentos: visiveis.size }),
      itens,
      montadaPorVoce: listagem.montadaPor === acesso.usuarioId,
      decididaPorNome: listagem.decididaPorNome,
      decididaEm: listagem.decididaEm?.toISOString() ?? null,
      motivoRecusa: listagem.motivoRecusa,
      editalPublicadoEm: listagem.editalPublicadoEm?.toISOString() ?? null,
      editalAte: listagem.editalAte,
      executadaPorNome: listagem.executadaPorNome,
      executadaEm: listagem.executadaEm?.toISOString() ?? null,
      acoes: acoesPara(listagem, acesso, editalObrigatorio, new Date()),
    };
  }

  /** Sai da cópia gravada na montagem: não muda se o Acervo mudar, nem depois da execução. */
  async pdf(id: string, peca: PecaDaListagem, user: JwtPayload): Promise<PdfPronto> {
    const { listagem, visiveis } = await this.consultar(id, user);
    if (peca === 'edital' && listagem.editalPublicadoEm === null) throw new ConflictException('O edital ainda não foi publicado');
    if (peca === 'termo' && listagem.executadaEm === null) throw new ConflictException('A Listagem ainda não foi executada');
    return pdfDaListagem(peca, { ...listagem, itens: porOrdem(listagem) }, visiveis);
  }

  async aprovar(id: string, user: JwtPayload, origem: OrigemDoPedido): Promise<ListagemDto> {
    const listagem = await this.agir('APROVAR', id, user, async (travada) => {
      await this.exigirAcessoATudo(travada);
      const { manager, quem, agora } = travada;
      const { comissao, editalObrigatorio } = await this.configuracao.ler(manager);
      await manager.update(ListagemEliminacao, id, {
        status: STATUS_LISTAGEM.APROVADA,
        decididaPor: quem.id, decididaPorNome: quem.nome, decididaEm: agora,
        comissao: comissao.map(({ nome, cargo }) => ({ nome, cargo })),
        editalObrigatorio,
      });
      return travada.listagem;
    });
    this.auditar('APROVAR_LISTAGEM', listagem, user, origem);
    return this.detalhe(id, user);
  }

  async recusar(id: string, { motivo }: RecusarListagemInput, user: JwtPayload, origem: OrigemDoPedido): Promise<ListagemDto> {
    const listagem = await this.agir('RECUSAR', id, user, async ({ manager, listagem, quem, agora }) => {
      await manager.update(ListagemEliminacao, id, {
        status: STATUS_LISTAGEM.RECUSADA, motivoRecusa: motivo,
        decididaPor: quem.id, decididaPorNome: quem.nome, decididaEm: agora,
      });
      await devolverItens(manager, id);
      return listagem;
    });
    this.auditar('RECUSAR_LISTAGEM', listagem, user, origem, { motivoRecusa: motivo });
    return this.detalhe(id, user);
  }

  async publicarEdital(id: string, user: JwtPayload, origem: OrigemDoPedido): Promise<ListagemDto> {
    const { listagem, editalAte } = await this.agir('PUBLICAR_EDITAL', id, user, async ({ manager, listagem, quem, agora }) => {
      const { editalPrazoDias } = await this.configuracao.ler(manager);
      const editalAte = diasDepois(hojeNoFusoDaInstancia(agora), editalPrazoDias);
      await manager.update(ListagemEliminacao, id, {
        status: STATUS_LISTAGEM.EM_EDITAL, editalPublicadoPorNome: quem.nome, editalPublicadoEm: agora, editalAte,
      });
      return { listagem, editalAte };
    });
    this.auditar('PUBLICAR_EDITAL', listagem, user, origem, { editalAte });
    return this.detalhe(id, user);
  }

  async cancelar(id: string, user: JwtPayload, origem: OrigemDoPedido): Promise<ListagemDto> {
    const listagem = await this.agir('CANCELAR', id, user, async ({ manager, listagem, quem, agora }) => {
      await manager.update(ListagemEliminacao, id, {
        status: STATUS_LISTAGEM.CANCELADA, canceladaPorNome: quem.nome, canceladaEm: agora,
      });
      await devolverItens(manager, id);
      return listagem;
    });
    this.auditar('CANCELAR_LISTAGEM', listagem, user, origem);
    return this.detalhe(id, user);
  }

  /** Trava a Listagem, confere quem age e a situação dela, e grava. Dois atos juntos: o segundo vê o primeiro. */
  async agir<T>(acao: AcaoNaListagem, id: string, user: JwtPayload, gravar: (travada: ListagemTravada) => Promise<T>): Promise<T> {
    const acesso = await this.contaAtual.acesso(user);
    return this.dataSource.transaction(async (manager) => {
      const listagem = await manager.findOne(ListagemEliminacao, { where: { id }, lock: { mode: 'pessimistic_write' } });
      const { permissoes, outraPessoa } = REGRAS_DA_ACAO[acao];
      const daPessoa = exigirNaListagem(listagem, permissoes, acesso);
      const departamento = (await travarDepartamentos(manager, [daPessoa.departamentoId])).get(daPessoa.departamentoId);
      if (!departamento?.isActive) throw new ForbiddenException(RECUSA_SO_LEITURA);
      if (outraPessoa && daPessoa.montadaPor === acesso.usuarioId) throw new ForbiddenException(RECUSA_DE_QUEM_MONTOU);
      const agora = new Date();
      const { editalObrigatorio } = await this.configuracao.ler(manager);
      const recusa = recusaDoEstado(acao, daPessoa, editalObrigatorio, agora);
      if (recusa !== null) throw new ConflictException(recusa);
      const { name } = await manager.findOneOrFail(User, { where: { id: acesso.usuarioId } });
      return gravar({ manager, listagem: daPessoa, acesso, quem: { id: acesso.usuarioId, nome: name }, agora });
    });
  }

  /** Quem aprova ou executa responde por tudo o que está na Listagem: precisa ver tudo. */
  async exigirAcessoATudo({ manager, listagem, acesso }: ListagemTravada): Promise<void> {
    const documentos = await manager.find(ListagemDocumento, { where: { item: { listagemId: listagem.id } } });
    const visiveis = await this.itens.visiveisNoRetrato(documentos.map(noRetrato), listagem.departamentoId, acesso);
    if (documentos.some(({ documentId }) => !visiveis.has(documentId))) throw new ForbiddenException(RECUSA_SEM_ACESSO);
  }

  auditar(
    acao: AcaoDaListagem,
    listagem: ListagemEliminacao,
    user: JwtPayload,
    origem: OrigemDoPedido,
    dadosNovos: Record<string, unknown> = {},
  ): void {
    void this.auditLogsService.log({
      usuarioId: user.sub, acao, entidade: 'ListagemEliminacao', entidadeId: listagem.id,
      dadosNovos: { numero: numeroPorExtenso(listagem), departamentoId: listagem.departamentoId, ...dadosNovos },
      ...origem,
    });
  }

  private async consultar(id: string, user: JwtPayload) {
    const acesso = await this.contaAtual.acesso(user);
    const listagem = exigirNaListagem(
      await this.dataSource.manager.findOne(ListagemEliminacao, { where: { id }, relations: { itens: { documentos: true } } }),
      QUEM_CONSULTA,
      acesso,
    );
    const documentos = listagem.itens.flatMap((item) => item.documentos.map(noRetrato));
    return { listagem, acesso, visiveis: await this.itens.visiveisNoRetrato(documentos, listagem.departamentoId, acesso) };
  }

  private async copiar(manager: EntityManager, listagemId: string, itens: readonly ItemDaGestao[], agora: Date): Promise<void> {
    const emPapel = await dossiesEmPapel(manager, itens);
    const documentos: Partial<ListagemDocumento>[] = [];
    for (const [ordem, item] of itens.entries()) {
      const { regra } = prazoDeGuarda(item, agora);
      const datas = item.documentos.map(({ dataDocumento }) => toIsoDate(dataDocumento)).sort();
      const [dataInicial] = datas;
      const dataFinal = datas.at(-1);
      if (!regra || !item.avaliacao || !dataInicial || !dataFinal) throw new Error(`Item ${item.id} sem regra na montagem`);
      const { id: listagemItemId } = await manager.save(ListagemItem, {
        listagemId, ordem, itemTipo: item.tipo, itemId: item.id, avaliacaoId: item.avaliacao.id,
        nome: item.nome, numeroProtocolo: item.numeroProtocolo,
        classe: `${regra.classeCodigo} ${regra.classeNome}`, temporalidadeVersao: regra.temporalidadeVersao,
        inicioContagem: regra.inicioContagem, cumpridoEm: regra.cumpridoEm, dataInicial, dataFinal,
        temSuporteFisico: emPapel.has(item.id) || item.documentos.some(({ origem }) => origem === 'DIGITALIZADO'),
      });
      for (const documento of item.documentos) {
        documentos.push({
          listagemItemId, documentId: documento.id, nome: documento.nome, numeroProtocolo: documento.numeroProtocolo,
          nivelAcesso: documento.nivelAcesso, dataDocumento: toIsoDate(documento.dataDocumento),
          ...(documento.temporalidadeId !== null && { temporalidadeId: documento.temporalidadeId }), arquivoChave: documento.arquivoChave,
        });
      }
    }
    // Em partes: o Postgres limita os parâmetros de uma consulta.
    await manager.save(ListagemDocumento, documentos, { chunk: 500 });
  }
}

const noRetrato = ({ documentId, nivelAcesso }: ListagemDocumento) => ({ id: documentId, nivelAcesso });

export const porOrdem = ({ itens }: ListagemEliminacao): ListagemItem[] => [...itens].sort((a, b) => a.ordem - b.ordem);

function exigirNaListagem(
  listagem: ListagemEliminacao | null,
  permissoes: readonly PermissaoDoDepartamento[],
  acesso: Acesso,
): ListagemEliminacao {
  if (!listagem || !temNoDepartamento(acesso, 'VISUALIZAR', listagem.departamentoId)) {
    throw new NotFoundException('Listagem de eliminação não encontrada');
  }
  if (!permissoes.some((permissao) => temNoDepartamento(acesso, permissao, listagem.departamentoId))) {
    throw new ForbiddenException('Você não tem permissão para isto neste departamento');
  }
  return listagem;
}

/** Recusada ou cancelada, os itens voltam a poder mudar e entrar em outra. */
const devolverItens = (manager: EntityManager, listagemId: string) =>
  manager.update(ListagemItem, { listagemId }, { emAndamento: false });

function recusaDaMontagem(item: ItemDaGestao, agora: Date): ItemRecusado[] {
  const nome = nomeDoItem(item);
  if (item.emListagem) return [recusado(item, 'CONFLITO', `${nome} já está em uma Listagem de eliminação em andamento`)];
  const motivo = recusaDeEliminar(item, agora);
  if (motivo !== null) return [recusado(item, 'CONFLITO', `${nome} ${motivo}`)];
  return temOculto(item)
    ? [recusado(item, 'PROIBIDO', `${nome} guarda itens a que você não tem acesso, e você não pode incluí-lo na Listagem`)]
    : [];
}

/** O Suporte é do Arquivo em que o Dossiê está. */
async function dossiesEmPapel(manager: EntityManager, itens: readonly ItemDaGestao[]): Promise<ReadonlySet<string>> {
  const arquivoDe = new Map(itens.flatMap(({ dossie }) => (dossie?.arquivoId ? [[dossie.id, dossie.arquivoId] as const] : [])));
  const arquivos = await manager.find(Arquivo, { where: { id: In([...arquivoDe.values()]) } });
  const emPapel = new Set(arquivos.filter(({ suporte }) => suporte !== SUPORTE_ARQUIVO.DIGITAL).map(({ id }) => id));
  return new Set([...arquivoDe].filter(([, arquivoId]) => emPapel.has(arquivoId)).map(([id]) => id));
}

function diasDepois(iso: string, dias: number): string {
  const data = new Date(`${iso}T00:00:00Z`);
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
}

const paraResumo = (listagem: ListagemEliminacao, contagem: Pick<ListagemResumoDto, 'itens' | 'documentos'>): ListagemResumoDto => ({
  id: listagem.id,
  numero: numeroPorExtenso(listagem),
  status: listagem.status,
  ...contagem,
  montadaPorNome: listagem.montadaPorNome,
  montadaEm: listagem.montadaEm.toISOString(),
});
