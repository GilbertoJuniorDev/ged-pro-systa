import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, IsNull } from 'typeorm';
import { Avaliacao, DESTINACAO_FINAL, DOCUMENT_FASE, Document, EnvioParaAvaliacao, User } from '@ged/database';
import {
  ABA_AVALIACAO,
  DECISAO_AVALIACAO,
  IMPEDIMENTO_ITEM,
  TIPO_ITEM,
  type AbaAvaliacao,
  type AvaliarInput,
  type DecisaoAvaliacao,
  type EnviarParaAvaliacaoInput,
  type EnvioParaAvaliacaoDto,
  type ImpedimentoItem,
  type JwtPayload,
  type PaginaDeItens,
} from '@ged/types';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { codigoPg, VIOLACAO_DE_UNICIDADE } from '../../../common/database/codigo-pg';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { DocumentsService, toIsoDate } from '../../documents/documents.service';
import { estaVencido } from '../../documents/validade';
import { cumpriuOsPrazos, destinacaoPrevista, nomeDoItem, prazoDeGuarda, temOculto, type ItemDaGestao } from '../itens/item-da-gestao';
import { ItensDaGestaoService } from '../itens/itens-da-gestao.service';
import type { RecorteDeItens } from '../itens/itens-da-gestao.repository';
import { exigirTodos, recusado, type ItemRecusado } from '../itens/recusa-do-lote';
import type { OrigemDoPedido } from '../origem-do-pedido';
import { textoOuNulo } from '../texto-ou-nulo';

export interface ConsultaDaAvaliacao {
  readonly departamentoId: string;
  readonly aba: AbaAvaliacao;
  readonly page?: number;
  readonly limit?: number;
}

const RECORTE_DA_ABA: Readonly<Record<AbaAvaliacao, RecorteDeItens>> = {
  [ABA_AVALIACAO.ELIMINACAO]: 'PARA_ELIMINACAO',
  [ABA_AVALIACAO.RECOLHIMENTO]: 'PARA_RECOLHIMENTO',
  [ABA_AVALIACAO.ENVIADOS]: 'ENVIADOS',
};

/** Avaliação (AV-01 a AV-05): a decisão sobre o que cumpriu os prazos na Fase Intermediária. */
@Injectable()
export class AvaliacaoService {
  constructor(
    private readonly itens: ItensDaGestaoService,
    private readonly documentsService: DocumentsService,
    private readonly auditLogsService: AuditLogsService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async listar({ aba, ...consulta }: ConsultaDaAvaliacao, user: JwtPayload): Promise<PaginaDeItens> {
    const acesso = await this.itens.exigirNoDepartamento(['TRANSFERIR_RECOLHER'], consulta.departamentoId, user);
    const agora = new Date();
    const pagina = await this.itens.listar({ ...consulta, recorte: RECORTE_DA_ABA[aba] }, acesso, (item) => ({
      prazo: prazoDeGuarda(item, agora),
      impedimento: impedimentoDe(item, aba, agora),
    }));
    if (aba !== ABA_AVALIACAO.ENVIADOS) return pagina;
    const envios = await this.dataSource.manager.find(EnvioParaAvaliacao, {
      where: { documentId: In(pagina.data.map(({ id }) => id)), resolvidoEm: IsNull() },
    });
    const envioDe = new Map(envios.map((envio) => [envio.documentId, paraEnvioDto(envio)]));
    return { ...pagina, data: pagina.data.map((item) => ({ ...item, envio: envioDe.get(item.id) ?? null })) };
  }

  async avaliar(input: AvaliarInput, user: JwtPayload, origem: OrigemDoPedido): Promise<void> {
    const { decisao } = input;
    const justificativa = textoOuNulo(input.justificativa);
    const prorrogadoAte = decisao === DECISAO_AVALIACAO.PRORROGAR ? (input.prorrogadoAte ?? null) : null;
    if (decisao === DECISAO_AVALIACAO.PRORROGAR) {
      if (prorrogadoAte === null || prorrogadoAte <= hojeNoFusoDaInstancia()) {
        throw new BadRequestException('Informe até quando prorrogar: uma data futura');
      }
      if (justificativa === null) throw new BadRequestException('Informe a justificativa para prorrogar');
    }

    const decididos = await this.itens.emLote(
      { refs: input.itens, permissao: 'TRANSFERIR_RECOLHER' },
      user,
      async ({ manager, itens, quem }) => {
        const agora = new Date();
        exigirTodos(itens.flatMap((item) => recusaDaDecisao(item, decisao, agora)));
        if (justificativa === null && itens.some((item) => decisao !== decisaoPrevista(item))) {
          throw new BadRequestException('Informe a justificativa: a decisão é diferente da Destinação prevista');
        }
        // Pelo item, e não por `avaliacao`: a que deixou de valer para o Dossiê também sai.
        await manager.update(Avaliacao, { itemId: In(itens.map(({ id }) => id)), substituidaEm: IsNull() }, { substituidaEm: agora });
        await manager.insert(
          Avaliacao,
          itens.map(({ tipo, id, documentos }) => ({
            itemTipo: tipo, itemId: id, decisao, justificativa, prorrogadoAte, documentos: documentos.map((documento) => documento.id),
            decididoPor: quem.id, decididoPorNome: quem.nome, decididoEm: agora,
          })),
        );
        await manager.update(
          EnvioParaAvaliacao,
          { documentId: In(itens.flatMap(({ tipo, id }) => (tipo === TIPO_ITEM.DOCUMENTO ? [id] : []))), resolvidoEm: IsNull() },
          { resolvidoEm: agora, resolvidoPor: quem.id },
        );
        return itens;
      },
    );
    for (const { tipo, id, avaliacao, documentos } of decididos) {
      const [documento] = documentos;
      void this.auditLogsService.log({
        usuarioId: user.sub,
        ...(tipo === TIPO_ITEM.DOCUMENTO && documento
          ? { acao: 'AVALIAR_DOCUMENTO', entidade: 'Document', nivelAcesso: documento.nivelAcesso }
          : { acao: 'AVALIAR_DOSSIE', entidade: 'Dossie' }),
        entidadeId: id,
        dadosAnteriores: avaliacao && {
          decisao: avaliacao.decisao, justificativa: avaliacao.justificativa, prorrogadoAte: avaliacao.prorrogadoAte,
        },
        dadosNovos: { decisao, justificativa, prorrogadoAte },
        ...origem,
      });
    }
  }

  /** Do Acervo: um Documento com a Validade vencida. Não antecipa a Eliminação. */
  async enviar(input: EnviarParaAvaliacaoInput, user: JwtPayload, origem: OrigemDoPedido): Promise<EnvioParaAvaliacaoDto> {
    const { id } = await this.documentsService.findOnePara(['TRANSFERIR_RECOLHER'], input.documentId, user);
    const { documento, envio } = await this.dataSource.transaction(async (manager) => {
      // Relido com a linha travada: a Validade ou a Fase podem ter acabado de mudar.
      const documento = await manager.findOne(Document, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!documento || documento.excluidoEm) throw new NotFoundException('Documento não encontrado');
      if (documento.departamentoId === null) {
        throw new ConflictException('Documento sem departamento não pode ser enviado para avaliação');
      }
      if (documento.fase === DOCUMENT_FASE.PERMANENTE) {
        throw new ConflictException('O documento já foi recolhido à guarda permanente');
      }
      if (documento.validade === null || !estaVencido(toIsoDate(documento.validade))) {
        throw new ConflictException('Só um documento com a validade vencida pode ser enviado para avaliação');
      }
      const quem = await manager.findOneOrFail(User, { where: { id: user.sub } });
      try {
        const envio = await manager.save(EnvioParaAvaliacao, {
          documentId: id, motivo: input.motivo, enviadoPor: quem.id, enviadoPorNome: quem.name, enviadoEm: new Date(),
        });
        return { documento, envio };
      } catch (erro) {
        if (codigoPg(erro) !== VIOLACAO_DE_UNICIDADE) throw erro;
        throw new ConflictException('O documento já foi enviado para avaliação');
      }
    });
    void this.auditLogsService.log({
      usuarioId: user.sub, acao: 'ENVIAR_PARA_AVALIACAO', entidade: 'Document', entidadeId: id,
      nivelAcesso: documento.nivelAcesso, dadosNovos: { motivo: input.motivo }, ...origem,
    });
    return paraEnvioDto(envio);
  }

  /** Manter como está: sai de "Enviados para avaliação", e nada muda no Documento. */
  async manter(documentId: string, user: JwtPayload, origem: OrigemDoPedido): Promise<void> {
    const { id, nivelAcesso } = await this.documentsService.findOnePara(['TRANSFERIR_RECOLHER'], documentId, user);
    const { affected } = await this.dataSource.manager.update(
      EnvioParaAvaliacao,
      { documentId: id, resolvidoEm: IsNull() },
      { resolvidoEm: new Date(), resolvidoPor: user.sub },
    );
    if (!affected) throw new NotFoundException('O documento não está mais em "Enviados para avaliação"');
    void this.auditLogsService.log({
      usuarioId: user.sub, acao: 'MANTER_NA_AVALIACAO', entidade: 'Document', entidadeId: id, nivelAcesso, ...origem,
    });
  }
}

/** O que a tela diz antes de a pessoa tentar; `recusaDaDecisao` é quem recusa. */
function impedimentoDe(item: ItemDaGestao, aba: AbaAvaliacao, agora: Date): ImpedimentoItem | null {
  if (item.emListagem) return IMPEDIMENTO_ITEM.EM_LISTAGEM;
  if (item.dentroDeDossie) return IMPEDIMENTO_ITEM.DENTRO_DE_DOSSIE;
  if (!cumpriuOsPrazos(item, agora)) return IMPEDIMENTO_ITEM.PRAZO_NAO_CUMPRIDO;
  return aba === ABA_AVALIACAO.ELIMINACAO && temOculto(item) ? IMPEDIMENTO_ITEM.GUARDA_ITENS_SEM_ACESSO : null;
}

const decisaoPrevista = (item: ItemDaGestao): DecisaoAvaliacao =>
  destinacaoPrevista(item) === DESTINACAO_FINAL.ELIMINACAO ? DECISAO_AVALIACAO.ELIMINAR : DECISAO_AVALIACAO.PERMANENTE;

function recusaDaDecisao(item: ItemDaGestao, decisao: DecisaoAvaliacao, agora: Date): ItemRecusado[] {
  const nome = nomeDoItem(item);
  if (item.dentroDeDossie) {
    return [recusado(item, 'CONFLITO', `${nome} está em um Dossiê, que é avaliado inteiro`)];
  }
  if (item.emListagem) return [recusado(item, 'CONFLITO', `${nome} está em uma Listagem de eliminação em andamento`)];
  if (!cumpriuOsPrazos(item, agora)) {
    return [recusado(item, 'CONFLITO', `${nome} ainda não cumpriu os prazos de guarda na Fase Intermediária`)];
  }
  if (decisao !== DECISAO_AVALIACAO.ELIMINAR) return [];
  if (decisaoPrevista(item) !== DECISAO_AVALIACAO.ELIMINAR) {
    return [recusado(item, 'CONFLITO', `${nome} está previsto para guarda permanente e não pode ser eliminado`)];
  }
  return temOculto(item)
    ? [recusado(item, 'PROIBIDO', `${nome} guarda itens a que você não tem acesso, e você não pode decidir eliminá-lo`)]
    : [];
}

const paraEnvioDto = ({ motivo, enviadoPorNome, enviadoEm }: EnvioParaAvaliacao): EnvioParaAvaliacaoDto => ({
  motivo,
  enviadoPorNome,
  enviadoEm: enviadoEm.toISOString(),
});
