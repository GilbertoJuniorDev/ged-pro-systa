import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import { Document, Dossie, ListagemDocumento, ListagemEliminacao, ListagemItem } from '@ged/database';
import { STATUS_LISTAGEM, TIPO_ITEM, type ExecutarListagemInput, type ItemRef, type JwtPayload, type ListagemDto } from '@ged/types';
import { hojeComoData } from '../../../common/datas/data-civil';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { nomeDoItem } from '../itens/item-da-gestao';
import { chaveDe, ITENS_DA_GESTAO_REPOSITORY, type IItensDaGestaoRepository } from '../itens/itens-da-gestao.repository';
import { numeroPorExtenso } from '../numeracao.repository';
import type { OrigemDoPedido } from '../origem-do-pedido';
import { ConteudosEliminadosService } from './conteudos-eliminados.service';
import { EliminacaoService, porOrdem, type ListagemTravada } from './eliminacao.service';
import { continuaIgual, recusaDeEliminar } from './listagem';

/** Se a execução está liberada nesta versão (`EXECUCAO_DE_ELIMINACAO_DISPONIVEL`). */
export const EXECUCAO_DE_ELIMINACAO = 'EXECUCAO_DE_ELIMINACAO';

const NOMES_NA_RECUSA = 5;

/**
 * Executar a Listagem (EL-05): apaga os itens dela, e só eles, de uma vez. Confere tudo de novo com as linhas
 * travadas; se algo não é mais o que foi aprovado, nada é apagado. O Conteúdo sai do Storage depois.
 */
@Injectable()
export class ExecutarListagemUseCase {
  constructor(
    @Inject(EXECUCAO_DE_ELIMINACAO) private readonly disponivel: boolean,
    @Inject(ITENS_DA_GESTAO_REPOSITORY) private readonly itens: IItensDaGestaoRepository,
    private readonly eliminacao: EliminacaoService,
    private readonly conteudos: ConteudosEliminadosService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async executar(id: string, input: ExecutarListagemInput, user: JwtPayload, origem: OrigemDoPedido): Promise<ListagemDto> {
    if (!this.disponivel) throw new ConflictException('A execução da eliminação ainda não está disponível nesta versão');
    const { listagem, itens } = await this.eliminacao.agir('EXECUTAR', id, user, async (travada) => {
      const { manager, listagem, quem, agora } = travada;
      if (input.confirmacao !== numeroPorExtenso(listagem)) {
        throw new BadRequestException('O número digitado não é o desta Listagem. Nada foi eliminado');
      }
      await this.eliminacao.exigirAcessoATudo(travada);
      const itens = porOrdem(
        await manager.findOneOrFail(ListagemEliminacao, { where: { id }, relations: { itens: { documentos: true } } }),
      );
      const metodos = metodosDe(itens, input.descartes);
      await this.exigirIguais(travada, itens);

      // Antes de apagar: é o que solta a trava dos itens no banco.
      await manager.update(ListagemItem, { listagemId: id }, { emAndamento: false });
      await apagar(manager, itens, agora);
      for (const { id: itemId, ...item } of itens) {
        const metodoDescarte = metodos.get(chaveDe(refDe(item)));
        if (metodoDescarte !== undefined) await manager.update(ListagemItem, itemId, { metodoDescarte });
      }
      await manager.update(ListagemDocumento, { listagemItemId: In(itens.map((item) => item.id)) }, { eliminadoEm: agora });
      await manager.update(ListagemEliminacao, id, {
        status: STATUS_LISTAGEM.EXECUTADA, executadaPor: quem.id, executadaPorNome: quem.nome, executadaEm: agora,
      });
      return { listagem, itens };
    });
    // Só com tudo gravado: desfeita a transação, nenhum Conteúdo pode ter saído.
    void this.conteudos.apagarPendentes();
    this.auditar(listagem, itens, input, user, origem);
    return this.eliminacao.detalhe(id, user);
  }

  private async exigirIguais({ manager, listagem, acesso, agora }: ListagemTravada, copias: readonly ListagemItem[]): Promise<void> {
    const refs = copias.map(refDe);
    await this.itens.travar(manager, refs);
    const atuais = new Map((await this.itens.carregar(manager, refs, acesso)).map((item) => [chaveDe(item), item]));
    const mudaram = copias.filter((copia) => {
      const item = atuais.get(chaveDe(refDe(copia)));
      return !item || recusaDeEliminar(item, agora) !== null || !continuaIgual(copia, item, listagem.departamentoId, agora);
    });
    if (mudaram.length === 0) return;
    // O nome é o da cópia, que esta pessoa já pode ver; o que mudou dentro do Dossiê não se diz.
    const nomes = mudaram.map(({ itemTipo, nome }) => nomeDoItem({ tipo: itemTipo, nome }));
    const demais = nomes.length - NOMES_NA_RECUSA;
    throw new ConflictException({
      message:
        `Nada foi eliminado. Mudou depois que a Listagem foi montada: ${nomes.slice(0, NOMES_NA_RECUSA).join('; ')}` +
        `${demais > 0 ? `; e mais ${demais}` : ''}. Cancele a Listagem e avalie de novo`,
      details: { itens: mudaram.map((copia) => ({ ...refDe(copia), motivo: 'Mudou depois que a Listagem foi montada' })) },
    });
  }

  private auditar(
    listagem: ListagemEliminacao,
    itens: readonly ListagemItem[],
    { descartes }: ExecutarListagemInput,
    user: JwtPayload,
    origem: OrigemDoPedido,
  ): void {
    const numero = numeroPorExtenso(listagem);
    const metodoDe = new Map(descartes.map((descarte) => [chaveDe(descarte), descarte.metodo]));
    this.eliminacao.auditar('EXECUTAR_LISTAGEM', listagem, user, origem, { itens: itens.length });
    for (const item of itens) {
      const metodoDescarte = metodoDe.get(chaveDe(refDe(item))) ?? null;
      if (item.itemTipo === TIPO_ITEM.DOSSIE) {
        void this.auditLogsService.log({
          usuarioId: user.sub, acao: 'ELIMINAR_DOSSIE', entidade: 'Dossie', entidadeId: item.itemId,
          dadosAnteriores: { nome: item.nome, classe: item.classe }, dadosNovos: { listagem: numero, metodoDescarte }, ...origem,
        });
      }
      for (const { documentId, nome, numeroProtocolo, nivelAcesso } of item.documentos) {
        void this.auditLogsService.log({
          usuarioId: user.sub, acao: 'ELIMINAR_DOCUMENTO', entidade: 'Document', entidadeId: documentId, nivelAcesso,
          dadosAnteriores: { nome, numeroProtocolo }, dadosNovos: { listagem: numero, metodoDescarte }, ...origem,
        });
      }
    }
  }
}

const refDe = ({ itemTipo, itemId }: Pick<ListagemItem, 'itemTipo' | 'itemId'>): ItemRef => ({ tipo: itemTipo, id: itemId });

/** O método de cada item em papel; recusa se falta algum ou se vem o de um item que não é da Listagem. */
function metodosDe(itens: readonly ListagemItem[], descartes: ExecutarListagemInput['descartes']): ReadonlyMap<string, string> {
  const metodos = new Map(descartes.map((descarte) => [chaveDe(descarte), descarte.metodo]));
  const daListagem = new Set(itens.map((item) => chaveDe(refDe(item))));
  if ([...metodos.keys()].some((chave) => !daListagem.has(chave))) {
    throw new BadRequestException('Há um método de descarte para um item que não está na Listagem');
  }
  const sem = itens.find((item) => item.temSuporteFisico && !metodos.has(chaveDe(refDe(item))));
  if (sem) {
    throw new BadRequestException(`Informe o método de descarte: ${nomeDoItem({ tipo: sem.itemTipo, nome: sem.nome })} tem itens em papel`);
  }
  return metodos;
}

async function apagar(manager: EntityManager, itens: readonly ListagemItem[], agora: Date): Promise<void> {
  const documentos = itens.flatMap((item) => item.documentos.map(({ documentId }) => documentId));
  const dossies = itens.flatMap(({ itemTipo, itemId }) => (itemTipo === TIPO_ITEM.DOSSIE ? [itemId] : []));
  const { affected } = await manager
    .createQueryBuilder().delete().from(Document).where('id = ANY(:documentos)', { documentos }).execute();
  // Travados e conferidos: se a conta não fecha, algo está errado, e a transação volta atrás.
  if (affected !== documentos.length) throw new Error(`Eliminação: ${affected} de ${documentos.length} Documentos`);
  if (dossies.length === 0) return;
  // O que ainda aponta para eles está na Lixeira e não é eliminado: sai do Dossiê, como quando ele é removido.
  await manager.update(Document, { dossieId: In(dossies) }, { classeId: null, temporalidadeId: null, semClasseDesde: hojeComoData(agora) });
  const { affected: removidos } = await manager.delete(Dossie, { id: In(dossies) });
  if (removidos !== dossies.length) throw new Error(`Eliminação: ${removidos} de ${dossies.length} Dossiês`);
}
