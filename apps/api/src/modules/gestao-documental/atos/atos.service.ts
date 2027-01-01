import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { Ato, AtoItem, Company, DOCUMENT_FASE, Document, type DocumentFase } from '@ged/database';
import {
  DECISAO_AVALIACAO,
  PENDENCIA_ITEM,
  TIPO_ATO,
  TIPO_ITEM,
  type AtoDto,
  type JwtPayload,
  type PaginaDeItens,
  type PaginatedResult,
  type RegistrarAtoInput,
  type TipoAto,
} from '@ged/types';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { hojeComoData } from '../../../common/datas/data-civil';
import { temNoDepartamento, type Acesso } from '../../acesso/acesso';
import { ContaAtualService } from '../../acesso/conta-atual.service';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { toIsoDate } from '../../documents/documents.service';
import {
  aptoATransferir,
  cumpriuOsPrazos,
  naCorrente,
  naIntermediaria,
  nomeDoItem,
  prazoCorrente,
  prazoDeGuarda,
  type ItemDaGestao,
} from '../itens/item-da-gestao';
import { ItensDaGestaoService } from '../itens/itens-da-gestao.service';
import { exigirTodos, recusado, type ItemRecusado } from '../itens/recusa-do-lote';
import { NumeracaoRepository, numeroPorExtenso } from '../numeracao.repository';
import type { OrigemDoPedido } from '../origem-do-pedido';
import { pdfDoAto } from './pdf-do-ato';
import { textoOuNulo } from '../texto-ou-nulo';

export interface ConsultaDeAtos {
  readonly tipo: TipoAto;
  readonly departamentoId: string;
  readonly page?: number;
  readonly limit?: number;
}

export interface ConsultaDeItensDoAto extends ConsultaDeAtos {
  readonly classeId?: string;
  readonly aptos?: boolean;
}

export interface PdfPronto {
  readonly nome: string;
  readonly conteudo: Buffer;
}

interface RegrasDoTipo {
  readonly acao: 'REGISTRAR_GUIA_TRANSFERENCIA' | 'REGISTRAR_TERMO_RECOLHIMENTO';
  readonly noDocumento: 'TRANSFERIR_DOCUMENTO' | 'RECOLHER_DOCUMENTO';
  readonly novaFase: DocumentFase;
  /** Os Documentos do item que mudam de Fase. */
  readonly mudam: (item: ItemDaGestao) => readonly Document[];
  readonly recusa: (item: ItemDaGestao, agora: Date) => string | null;
  readonly prazo: typeof prazoCorrente;
}

const REGRAS: Readonly<Record<TipoAto, RegrasDoTipo>> = {
  [TIPO_ATO.TRANSFERENCIA]: {
    acao: 'REGISTRAR_GUIA_TRANSFERENCIA',
    noDocumento: 'TRANSFERIR_DOCUMENTO',
    novaFase: DOCUMENT_FASE.INTERMEDIARIA,
    mudam: naCorrente,
    prazo: prazoCorrente,
    recusa: (item, agora) => {
      if (naCorrente(item).length === 0) return 'não tem nada na Fase Corrente';
      const { pendencia } = prazoCorrente(item, agora);
      if (pendencia === PENDENCIA_ITEM.SEM_CLASSE) return 'está sem Classe e não pode ser transferido';
      return pendencia === PENDENCIA_ITEM.SEM_TEMPORALIDADE ? 'está sem Temporalidade e não pode ser transferido' : null;
    },
  },
  [TIPO_ATO.RECOLHIMENTO]: {
    acao: 'REGISTRAR_TERMO_RECOLHIMENTO',
    noDocumento: 'RECOLHER_DOCUMENTO',
    novaFase: DOCUMENT_FASE.PERMANENTE,
    mudam: naIntermediaria,
    prazo: prazoDeGuarda,
    recusa: (item, agora) =>
      item.avaliacao?.decisao !== DECISAO_AVALIACAO.PERMANENTE
        ? 'não foi avaliado para guarda permanente'
        : cumpriuOsPrazos(item, agora)
          ? null
          : 'não cumpriu os prazos de guarda na Fase Intermediária',
  },
};

/** Transferência e Recolhimento em lote (TR-02 a TR-05), com a Guia ou o Termo numerado. */
@Injectable()
export class AtosService {
  constructor(
    private readonly itens: ItensDaGestaoService,
    private readonly numeracao: NumeracaoRepository,
    private readonly contaAtual: ContaAtualService,
    private readonly auditLogsService: AuditLogsService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async listarItens({ tipo, aptos, ...consulta }: ConsultaDeItensDoAto, user: JwtPayload): Promise<PaginaDeItens> {
    const acesso = await this.itens.exigirNoDepartamento(['TRANSFERIR_RECOLHER'], consulta.departamentoId, user);
    const agora = new Date();
    const recorte = tipo === TIPO_ATO.RECOLHIMENTO ? 'A_RECOLHER' : aptos ? 'APTOS_A_TRANSFERIR' : 'A_TRANSFERIR';
    return this.itens.listar({ ...consulta, recorte }, acesso, (item) => ({
      prazo: REGRAS[tipo].prazo(item, agora),
      impedimento: null,
    }));
  }

  async registrar(input: RegistrarAtoInput, user: JwtPayload, origem: OrigemDoPedido): Promise<AtoDto> {
    const { tipo, departamentoId } = input;
    const regras = REGRAS[tipo];
    const justificativa = textoOuNulo(input.justificativa);
    const { ato, itens, acesso } = await this.itens.emLote(
      { refs: input.itens, permissao: 'TRANSFERIR_RECOLHER', departamentoId },
      user,
      async ({ manager, itens, departamentos, acesso, quem }) => {
        const agora = new Date();
        exigirTodos(itens.flatMap((item) => recusaDoAto(item, regras, agora)));
        const antesDoPrazo = (item: ItemDaGestao) => tipo === TIPO_ATO.TRANSFERENCIA && !aptoATransferir(item, agora);
        const cedo = itens.filter(antesDoPrazo);
        if (cedo.length > 0 && justificativa === null) {
          throw new BadRequestException({
            message: 'Informe a justificativa: há itens que ainda não cumpriram o prazo da Fase Corrente',
            details: { itens: cedo.map(({ tipo, id }) => ({ tipo, id, motivo: 'Ainda não cumpriu o prazo da Fase Corrente' })) },
          });
        }

        const mudam = itens.flatMap(regras.mudam);
        const { affected } = await manager.update(
          Document,
          { id: In(mudam.map(({ id }) => id)) },
          { fase: regras.novaFase, faseDesde: hojeComoData(agora) },
        );
        if (affected !== mudam.length) throw new ConflictException('Os itens mudaram. Atualize a página e tente de novo');

        const empresa = await manager.findOne(Company, { where: {} });
        const gravado = await manager.save(Ato, {
          tipo,
          ...(await this.numeracao.proximo(manager, tipo, agora)),
          departamentoId,
          departamentoNome: departamentos.get(departamentoId)?.nome ?? '',
          empresaNome: empresa?.razaoSocial ?? null,
          empresaCnpj: empresa?.cnpj ?? null,
          justificativa,
          novaLocalizacao: textoOuNulo(input.novaLocalizacao),
          registradoPor: quem.id,
          registradoPorNome: quem.nome,
          registradoEm: agora,
        });
        await manager.save(
          AtoItem,
          itens.map((item, ordem) => ({ atoId: gravado.id, ordem, ...retratoDoItem(item, regras, agora), antesDoPrazo: antesDoPrazo(item) })),
        );
        return { ato: gravado, itens, acesso };
      },
    );

    const numero = numeroPorExtenso(ato);
    const documentos = itens.flatMap(regras.mudam);
    void this.auditLogsService.log({
      usuarioId: user.sub, acao: regras.acao, entidade: 'Ato', entidadeId: ato.id,
      dadosNovos: { numero, departamentoId, itens: itens.length, justificativa, novaLocalizacao: ato.novaLocalizacao },
      ...origem,
    });
    for (const { id, nivelAcesso, fase, faseDesde } of documentos) {
      void this.auditLogsService.log({
        usuarioId: user.sub, acao: regras.noDocumento, entidade: 'Document', entidadeId: id, nivelAcesso,
        dadosAnteriores: { fase, faseDesde: toIsoDate(faseDesde) },
        dadosNovos: { fase: regras.novaFase, faseDesde: hojeNoFusoDaInstancia(), ato: numero, justificativa },
        ...origem,
      });
    }
    return this.paraDto(await this.recarregar(ato.id), acesso);
  }

  async listar({ tipo, departamentoId, page = 1, limit = 20 }: ConsultaDeAtos, user: JwtPayload): Promise<PaginatedResult<AtoDto>> {
    const acesso = await this.itens.exigirNoDepartamento(['TRANSFERIR_RECOLHER'], departamentoId, user);
    const [atos, total] = await this.dataSource.manager.findAndCount(Ato, {
      where: { tipo, departamentoId },
      relations: { itens: true },
      order: { ano: 'DESC', sequencia: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data: await Promise.all(atos.map((ato) => this.paraDto(ato, acesso))), total, page, limit };
  }

  /** Sai da cópia gravada no ato: não muda se o Acervo mudar. */
  async pdf(id: string, user: JwtPayload): Promise<PdfPronto> {
    const acesso = await this.contaAtual.acesso(user);
    const ato = await this.dataSource.manager.findOne(Ato, { where: { id }, relations: { itens: true } });
    if (!ato || !temNoDepartamento(acesso, 'VISUALIZAR', ato.departamentoId)) {
      throw new NotFoundException('Guia ou Termo não encontrado');
    }
    if (!temNoDepartamento(acesso, 'TRANSFERIR_RECOLHER', ato.departamentoId)) {
      throw new ForbiddenException('Você não tem permissão para isto neste departamento');
    }
    return pdfDoAto(ato, await this.visiveis(ato, acesso));
  }

  private recarregar(id: string): Promise<Ato> {
    return this.dataSource.manager.findOneOrFail(Ato, { where: { id }, relations: { itens: true } });
  }

  private visiveis({ departamentoId, itens }: Ato, acesso: Acesso): Promise<ReadonlySet<string>> {
    return this.itens.visiveisNoRetrato(itens.flatMap(({ documentos }) => documentos), departamentoId, acesso);
  }

  private async paraDto(ato: Ato, acesso: Acesso): Promise<AtoDto> {
    return {
      id: ato.id,
      tipo: ato.tipo,
      numero: numeroPorExtenso(ato),
      itens: ato.itens.length,
      documentos: (await this.visiveis(ato, acesso)).size,
      registradoPorNome: ato.registradoPorNome,
      registradoEm: ato.registradoEm.toISOString(),
    };
  }
}

function recusaDoAto(item: ItemDaGestao, { recusa }: RegrasDoTipo, agora: Date): ItemRecusado[] {
  const motivo = item.dentroDeDossie
    ? 'está em um Dossiê, que se transfere e se recolhe inteiro'
    : item.emListagem
      ? 'está em uma Listagem de eliminação em andamento'
      : recusa(item, agora);
  return motivo === null ? [] : [recusado(item, 'CONFLITO', `${nomeDoItem(item)} ${motivo}`)];
}

function retratoDoItem(item: ItemDaGestao, regras: RegrasDoTipo, agora: Date) {
  const { regra } = regras.prazo(item, agora);
  const mudam = regras.mudam(item);
  const [primeiro] = mudam;
  return {
    itemTipo: item.tipo,
    itemId: item.id,
    nome: item.nome,
    numeroProtocolo: item.tipo === TIPO_ITEM.DOCUMENTO ? item.numeroProtocolo : null,
    classe: item.classe ? `${item.classe.codigo} ${item.classe.nome}` : '',
    temporalidadeVersao: regra?.temporalidadeVersao ?? primeiro?.temporalidade?.versao ?? null,
    inicioContagem: regra?.inicioContagem ?? null,
    cumpridoEm: regra?.cumpridoEm ?? null,
    destinacao: regra?.destinacaoPrevista ?? null,
    localizacao: item.localizacao,
    documentos: mudam.map(({ id, nome, numeroProtocolo, nivelAcesso }) => ({ id, nome, numeroProtocolo, nivelAcesso })),
  };
}
