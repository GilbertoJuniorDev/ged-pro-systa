import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Repository, type EntityManager } from 'typeorm';
import {
  Avaliacao,
  Document,
  DOCUMENT_FASE,
  MODO_USO,
  NIVEL_ACESSO,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Department,
  Dossie,
} from '@ged/database';
import type { DocumentFase, NivelAcesso } from '@ged/database';
import { DECISAO_AVALIACAO, FILTRO_VALIDADE, TIPO_ITEM } from '@ged/types';
import type {
  AcaoNoDocumento,
  DepartamentoAdicionalDto,
  DepartamentoAdicionalInput,
  DocumentosIndicadoresDto,
  JwtPayload,
} from '@ged/types';
import { STORAGE_SERVICE } from '../storage/interfaces/storage.interface';
import type { IStorageService } from '../storage/interfaces/storage.interface';
import { exigirStorage } from '../storage/storage-indisponivel';
import { type Acesso, estaInativo, RECUSA_DE_ITEM_NOVO } from '../acesso/acesso';
import { podeNoDossie } from '../acesso/acesso-ao-arquivo-e-dossie';
import {
  abreFila,
  acoesNoDocumento,
  documentoNoAcesso,
  podeNoDestino,
  podeNoDocumento,
} from '../acesso/acesso-ao-documento';
import { acoesDoPedido, exigirAcoes } from '../acesso/acoes-do-pedido';
import { ContaAtualService } from '../acesso/conta-atual.service';
import { exigirDestinos } from '../acesso/departamento-de-destino';
import { adicionaisPorNome, entraEmInativo } from '../acesso/departamentos-adicionais';
import { ClassesService } from '../classes/classes.service';
import { ModoUsoService } from '../modo-uso/modo-uso.service';
import { hojeComoData } from '../../common/datas/data-civil';
import { validadeComoData } from './validade';
import {
  DOCUMENTO_NO_DOSSIE,
  NIVEIS_CONFIDENCIAIS,
  assertNaoMenosRestritoQueOPai,
} from '../nivel-acesso/nivel-acesso';
import { UploadDocumentUseCase } from './use-cases/upload-document.use-case';
import type {
  DocumentoProtocolado,
  UploadDocumentData,
} from './use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from './use-cases/apply-document-confidentiality.use-case';
import { DocumentResponseDto } from './dto/document-response.dto';
import type {
  ExclusaoPendenteResponse,
  TipoDocumentalResumo,
} from './dto/document-response.dto';
import { calcularCicloDeVida, situacaoDoDocumento, type CicloDeVida } from './ciclo-de-vida';
import { dossieDeDestino } from './dossie-de-destino';
import { resolverFundamento, type FundamentoPedido } from './fundamento';
import { temporalidadeDoDossie } from './temporalidade-do-dossie';
import {
  DOCUMENT_RELATIONS,
  DOCUMENT_REPOSITORY,
} from './interfaces/document-repository.interface';
import type {
  IDocumentRepository,
  ConsultaDeDocumentos,
  DocumentQueryFilter,
  NomesDoDocumento,
  PaginatedDocuments,
  UpdateDocumentData,
} from './interfaces/document-repository.interface';

export { DOCUMENT_REPOSITORY, DOCUMENT_RELATIONS };

export interface MudancaDeFase {
  readonly document: Document;
  readonly anterior: { readonly fase: DocumentFase; readonly faseDesde: string };
}

// Filtros da Lixeira e das Exclusões pendentes.
type FiltroDeExclusao = Pick<
  DocumentQueryFilter,
  'departamentoId' | 'incluirSemDepartamento' | 'search' | 'page' | 'limit'
>;

// RESTAURADO: saiu da Lixeira; PEDIDO_CANCELADO: tinha Exclusão pendente, que foi cancelada.
export interface Restauracao {
  readonly tipo: 'RESTAURADO' | 'PEDIDO_CANCELADO';
  readonly document: Document;
  readonly anterior: Document;
}

export interface DecisaoDeExclusao {
  readonly document: Document;
  // O Documento com o pedido, antes da decisão.
  readonly anterior: Document;
}

const SEM_PEDIDO_DE_EXCLUSAO = {
  exclusaoSolicitadaEm: null,
  exclusaoSolicitadaPor: null,
  motivoExclusaoSolicitada: null,
} as const satisfies UpdateDocumentData;

// Quem mais acessa o Documento: os departamentos adicionais, por nome, e as pessoas liberadas.
export interface LiberacoesDeAcesso {
  readonly departamentosAdicionais: readonly DepartamentoAdicionalDto[];
  readonly acessoUsuarioIds: string[];
}

const SEM_LIBERACOES: LiberacoesDeAcesso = { departamentosAdicionais: [], acessoUsuarioIds: [] };

// O que a pessoa pode em um Documento.
export interface AlcanceDoDocumento {
  /** O departamento dele está inativo: só leitura. */
  readonly departamentoInativo: boolean;
  readonly ve: boolean;
  // Vê também o Dossiê em que ele está. Um Público ou liberado abre a quem não vê o Dossiê.
  readonly veODossie: boolean;
  readonly acoes: readonly AcaoNoDocumento[];
  readonly liberacoes: LiberacoesDeAcesso;
}

const RECUSA: Readonly<Record<AcaoNoDocumento, string>> = {
  BAIXAR: 'Você não tem permissão para baixar este documento',
  EDITAR_DOCUMENTOS: 'Você não tem permissão para editar este documento',
  MUDAR_DEPARTAMENTO: 'Só quem edita os documentos do departamento dono pode mudar o departamento deste documento',
  EXCLUIR: 'Você não tem permissão para excluir este documento',
  GERENCIAR_LIXEIRA: 'Você não tem permissão para restaurar este documento',
  CLASSIFICAR: 'Você não tem permissão para classificar este documento',
  GERENCIAR_NIVEL_ACESSO: 'Você não tem permissão para gerenciar o nível de acesso deste documento',
  TRANSFERIR_RECOLHER: 'Você não tem permissão para transferir ou recolher este documento',
  APROVAR_EXCLUSAO: 'Você não tem permissão para aprovar ou recusar a exclusão deste documento',
};

/** No RED não há Fase, e a exclusão é direta: não há pedido a decidir. */
const SO_NO_GED: readonly AcaoNoDocumento[] = ['TRANSFERIR_RECOLHER', 'APROVAR_EXCLUSAO'];

const RECUSA_DA_FILA = {
  GERENCIAR_LIXEIRA: 'Você não tem permissão para ver a Lixeira',
  APROVAR_EXCLUSAO: 'Você não tem permissão para ver os pedidos de exclusão',
} as const;

export interface AdocaoDeTemporalidade {
  readonly document: Document;
  readonly anterior: {
    readonly temporalidadeId: string | null;
    readonly temporalidadeVersao: number | null;
  };
}

// Colunas `date` chegam como 'YYYY-MM-DD'; recém-atribuídas em memória, como Date.
export function toIsoDate(value: Date | string): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

// Shape of the data coming from UpdateDocumentDto (a plain, structurally-compatible
// object satisfies this — no need to import the DTO class itself into the service
// layer). `validade` is still an ISO date string here; `update()` converts it to a
// Date before delegating to the repository, same as UploadDocumentUseCase does for create.
export interface UpdateDocumentInputData extends FundamentoPedido {
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly validade?: string | null;
  readonly nivelAcesso?: NivelAcesso;
  // Diferente do atual, o documento muda de departamento.
  readonly departamentoId?: string;
  // Classe própria — só para documento avulso; em Dossiê vale a Classe do Dossiê.
  readonly classeId?: string;
  readonly dossieId?: string | null;
  readonly isActive?: boolean;
  readonly destaque?: boolean;
  readonly exigeCadastro?: boolean;
  readonly departamentosAdicionais?: readonly DepartamentoAdicionalInput[];
  readonly accessUserIds?: string[];
}

@Injectable()
export class DocumentsService {
  constructor(
    @Inject(DOCUMENT_REPOSITORY)
    private readonly documentRepository: IDocumentRepository,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
    private readonly uploadDocumentUseCase: UploadDocumentUseCase,
    private readonly classesService: ClassesService,
    @InjectRepository(Dossie)
    private readonly dossieRepo: Repository<Dossie>,
    @InjectRepository(DocumentAccessDepartment)
    private readonly documentAccessDepartmentRepo: Repository<DocumentAccessDepartment>,
    @InjectRepository(DocumentAccessUser)
    private readonly documentAccessUserRepo: Repository<DocumentAccessUser>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly applyConfidentiality: ApplyDocumentConfidentialityUseCase,
    private readonly modoUsoService: ModoUsoService,
    private readonly contaAtual: ContaAtualService,
  ) {}

  // No RED, respostas de Documento omitem Fase, prazos e Destinação. Consultado uma vez por
  // requisição e repassado a `toResponseDto`.
  async exibeCicloDeVida(): Promise<boolean> {
    return this.modoUsoService.permite([MODO_USO.GED]);
  }

  // O que a pessoa pode em cada um destes Documentos, com os perfis dela e as liberações deles lidos
  // uma vez só. Toda leitura e toda escrita de um Documento a pedido de alguém passa por aqui.
  async alcanceDe(
    documents: readonly Document[],
    user: JwtPayload,
  ): Promise<(document: Document) => AlcanceDoDocumento> {
    const [acesso, liberacoes, noGed] = await Promise.all([
      this.contaAtual.acesso(user),
      this.liberacoesDe(documents.map(({ id }) => id)),
      this.modoUsoService.permite([MODO_USO.GED]),
    ]);
    return (document) => {
      const doDocumento = liberacoes(document.id);
      const { departamentoId, dossie } = document;
      const noAcesso = documentoNoAcesso(document, {
        departamentosAdicionais: doDocumento.departamentosAdicionais,
        pessoasLiberadas: doDocumento.acessoUsuarioIds,
      });
      return {
        departamentoInativo: estaInativo(acesso, departamentoId),
        ve: podeNoDocumento(acesso, 'VISUALIZAR', noAcesso),
        veODossie: !!dossie && podeNoDossie(acesso, 'VISUALIZAR', dossie),
        acoes: acoesNoDocumento(acesso, noAcesso).filter((acao) => noGed || !SO_NO_GED.includes(acao)),
        liberacoes: doDocumento,
      };
    };
  }

  private async liberacoesDe(
    documentIds: readonly string[],
  ): Promise<(documentId: string) => LiberacoesDeAcesso> {
    if (documentIds.length === 0) return () => SEM_LIBERACOES;
    const where = { documentId: In([...documentIds]) };
    const [departamentos, usuarios] = await Promise.all([
      this.documentAccessDepartmentRepo.find({ where, relations: { departamento: true } }),
      this.documentAccessUserRepo.find({ where }),
    ]);
    return (documentId) => ({
      departamentosAdicionais: adicionaisPorNome(departamentos.filter((d) => d.documentId === documentId)),
      acessoUsuarioIds: usuarios.flatMap((u) => (u.documentId === documentId ? [u.usuarioId] : [])),
    });
  }

  async findAll(filter: DocumentQueryFilter, user: JwtPayload): Promise<PaginatedDocuments> {
    return this.documentRepository.findAll(await this.filtroComAcesso(filter, user));
  }

  // O que um Dossiê guarda, para quem o vê: não é lista de trabalho, e não pede o departamento.
  async findDoDossie(
    dossieId: string,
    filter: Pick<DocumentQueryFilter, 'search' | 'page' | 'limit'>,
    user: JwtPayload,
  ): Promise<PaginatedDocuments> {
    const acesso = await this.contaAtual.acesso(user);
    const dossie = await this.dataSource.manager.findOne(Dossie, { where: { id: dossieId } });
    if (!dossie || !podeNoDossie(acesso, 'VISUALIZAR', dossie)) {
      throw new NotFoundException('Dossiê não encontrado');
    }
    return this.documentRepository.findAll({ ...filter, dossieId: dossie.id, acesso });
  }

  // Totais gerais dos filtros da lista (ver DocumentosIndicadoresDto): cada um é a contagem do
  // filtro que a lista recebe quando o usuário o escolhe, então um nunca diverge da outra.
  async indicadores(
    filter: DocumentQueryFilter,
    user: JwtPayload,
  ): Promise<DocumentosIndicadoresDto> {
    const filtro = await this.filtroComAcesso(filter, user);
    const { departamentoId, incluirSemDepartamento, soDoDono, semDossie, acesso } = filtro;
    const [validos, vencidos, confidenciais, comClasse] = await Promise.all([
      this.documentRepository.count({ ...filtro, validade: FILTRO_VALIDADE.VALIDOS }),
      this.documentRepository.count({ ...filtro, validade: FILTRO_VALIDADE.VENCIDOS }),
      this.documentRepository.count({ ...filtro, nivelAcesso: NIVEIS_CONFIDENCIAIS }),
      this.documentRepository.count({
        departamentoId,
        incluirSemDepartamento,
        soDoDono,
        semDossie,
        acesso,
        comClasse: true,
      }),
    ]);
    return {
      total: validos + vencidos,
      validos,
      vencidos,
      confidenciais,
      usaClasse: comClasse > 0,
    };
  }

  // Valida os filtros e acrescenta quem consulta: lista e indicadores.
  private async filtroComAcesso(
    filter: DocumentQueryFilter,
    user: JwtPayload,
  ): Promise<ConsultaDeDocumentos> {
    if (filter.dossieId !== undefined && filter.semDossie === true) {
      throw new BadRequestException('Informe dossieId ou semDossie, não ambos');
    }
    // No RED não há Fase nem prazo: o filtro é recusado em vez de filtrar por um campo invisível.
    if (filter.fase !== undefined && !(await this.exibeCicloDeVida())) {
      throw new BadRequestException('O filtro por Fase existe apenas no modo GED');
    }
    if (filter.aptoTransferencia && !(await this.exibeCicloDeVida())) {
      throw new BadRequestException(
        'O filtro de aptos para transferência existe apenas no modo GED',
      );
    }
    return { ...filter, acesso: await this.contaAtual.acesso(user) };
  }

  // Não verifica acesso: quem chama já carregou o documento com `findOne`.
  nomesDoDocumento(id: string): Promise<NomesDoDocumento> {
    return this.documentRepository.findNomes(id);
  }

  // Quem não pode ver recebe 404, igual a documento inexistente ou na Lixeira.
  async findOne(id: string, user: JwtPayload): Promise<Document> {
    return (await this.carregarVisivel(id, user)).document;
  }

  private async carregarVisivel(
    id: string,
    user: JwtPayload,
  ): Promise<{ readonly document: Document; readonly alcance: AlcanceDoDocumento }> {
    const document = await this.documentRepository.findById(id);
    if (!document || document.excluidoEm !== null) {
      throw new NotFoundException('Documento não encontrado');
    }
    const alcance = (await this.alcanceDe([document], user))(document);
    if (!alcance.ve) {
      throw new NotFoundException('Documento não encontrado');
    }
    return { document, alcance };
  }

  // Quem não pode ver recebe 404; quem vê, mas não pode fazer tudo isto, 403.
  async findOnePara(
    acoes: readonly AcaoNoDocumento[],
    id: string,
    user: JwtPayload,
  ): Promise<Document> {
    const { document, alcance } = await this.carregarVisivel(id, user);
    exigir(acoes, alcance);
    return document;
  }

  // A Lixeira que a pessoa vê, inclusive o que ela não pode restaurar (`acoes` diz).
  async findAllNaLixeira(filter: FiltroDeExclusao, user: JwtPayload): Promise<PaginatedDocuments> {
    return this.documentRepository.findAll({
      ...filter,
      lixeira: true,
      acesso: await this.acessoAFila('GERENCIAR_LIXEIRA', user),
    });
  }

  // Os pedidos de exclusão que a pessoa vê, inclusive os que ela não pode decidir, como os dela.
  async findAllComExclusaoPendente(filter: FiltroDeExclusao, user: JwtPayload): Promise<PaginatedDocuments> {
    return this.documentRepository.findAll({
      ...filter,
      exclusaoPendente: true,
      acesso: await this.acessoAFila('APROVAR_EXCLUSAO', user),
    });
  }

  private async acessoAFila(codigo: keyof typeof RECUSA_DA_FILA, user: JwtPayload): Promise<Acesso> {
    const acesso = await this.contaAtual.acesso(user);
    if (!abreFila(acesso, codigo)) {
      throw new ForbiddenException(RECUSA_DA_FILA[codigo]);
    }
    return acesso;
  }

  // Exclusão direta (RED): o Documento vai para a Lixeira. No GED a rota é recusada pela
  // política de modo — lá a exclusão passa pelo pedido aprovado (#44), que termina no mesmo
  // `enviarParaLixeira`.
  async excluir(id: string, motivo: string, user: JwtPayload): Promise<Document> {
    const document = await this.findOnePara(['EXCLUIR'], id, user);
    return this.enviarParaLixeira(document, motivo, user.sub);
  }

  // Operação única de envio à Lixeira (exclusão direta e exclusão aprovada). Não verifica
  // acesso — quem chama já carregou o documento com `findOnePara`. Não toca o
  // Conteúdo: ele só sai do Storage na purga definitiva. Um pedido de exclusão pendente
  // perde o objeto e é encerrado junto.
  enviarParaLixeira(document: Document, motivo: string, excluidoPor: string): Promise<Document> {
    return this.documentRepository.update(document.id, {
      excluidoEm: new Date(),
      motivoExclusao: motivo,
      excluidoPor,
      ...SEM_PEDIDO_DE_EXCLUSAO,
    });
  }

  // Exclusão pendente (GED): o pedido fica no Documento até outro usuário aprová-lo ou
  // recusá-lo, ou até a restauração cancelá-lo.
  async solicitarExclusao(id: string, motivo: string, user: JwtPayload): Promise<Document> {
    const document = await this.findOnePara(['EXCLUIR'], id, user);
    if (exclusaoPendenteDe(document) !== null) {
      throw new ConflictException('Já existe um pedido de exclusão pendente para este documento');
    }
    return this.documentRepository.update(id, {
      exclusaoSolicitadaEm: new Date(),
      exclusaoSolicitadaPor: user.sub,
      motivoExclusaoSolicitada: motivo,
    });
  }

  // Aprovar: o Documento vai para a Lixeira com o motivo do pedido; quem exclui é o
  // aprovador, que não pode ser o solicitante.
  async aprovarExclusao(id: string, user: JwtPayload): Promise<DecisaoDeExclusao> {
    const { anterior, pedido } = await this.carregarPedidoParaDecidir(id, user);
    const document = await this.decidirPedido(id, pedido, {
      excluidoEm: new Date(),
      motivoExclusao: pedido.motivo,
      excluidoPor: user.sub,
      ...SEM_PEDIDO_DE_EXCLUSAO,
    });
    return { document, anterior };
  }

  // Recusar: o pedido é encerrado e o Documento segue como estava.
  async recusarExclusao(id: string, user: JwtPayload): Promise<DecisaoDeExclusao> {
    const { anterior, pedido } = await this.carregarPedidoParaDecidir(id, user);
    const document = await this.decidirPedido(id, pedido, SEM_PEDIDO_DE_EXCLUSAO);
    return { document, anterior };
  }

  // Decisão atômica: grava só se o pedido lido continua pendente (UPDATE condicional). Uma
  // aprovação, recusa ou cancelamento concorrente faz a outra decisão falhar com 409.
  private async decidirPedido(
    id: string,
    pedido: ExclusaoPendenteResponse,
    data: UpdateDocumentData,
  ): Promise<Document> {
    const document = await this.documentRepository.atualizarSePedidoPendente(
      id,
      { solicitadaEm: pedido.solicitadaEm, solicitadaPor: pedido.solicitadaPor },
      data,
    );
    if (document === null) {
      throw new ConflictException('O pedido de exclusão já foi decidido ou cancelado');
    }
    return document;
  }

  private async carregarPedidoParaDecidir(
    id: string,
    user: JwtPayload,
  ): Promise<{ anterior: Document; pedido: ExclusaoPendenteResponse }> {
    const { document: anterior, alcance } = await this.carregarVisivel(id, user);
    const pedido = exclusaoPendenteDe(anterior);
    // A decisão de acesso já recusa o próprio pedido; aqui, só o motivo que se diz.
    if (pedido?.solicitadaPor === user.sub) {
      throw new ForbiddenException('O pedido de exclusão deve ser decidido por outro usuário');
    }
    exigir(['APROVAR_EXCLUSAO'], alcance);
    if (pedido === null) {
      throw new ConflictException('O documento não tem pedido de exclusão pendente');
    }
    return { anterior, pedido };
  }

  // Restaurar vale nos dois modos e devolve o Documento exatamente como estava. Documento
  // fora da Lixeira com Exclusão pendente: restaurar cancela o pedido.
  async restaurar(id: string, user: JwtPayload): Promise<Restauracao> {
    const anterior = await this.documentRepository.findById(id);
    const pedido = anterior && anterior.excluidoEm === null ? exclusaoPendenteDe(anterior) : null;
    if (!anterior || (anterior.excluidoEm === null && pedido === null)) {
      throw new NotFoundException('Documento não encontrado na Lixeira');
    }
    // Como `carregarVisivel`, que não abre o que está na Lixeira.
    const alcance = (await this.alcanceDe([anterior], user))(anterior);
    if (!alcance.ve) {
      throw new NotFoundException('Documento não encontrado na Lixeira');
    }
    if (pedido !== null) {
      // Segregação de funções: só o solicitante desiste do próprio pedido; os demais
      // decidem pela recusa (permissão de aprovar exclusão + motivo).
      if (pedido.solicitadaPor !== user.sub) {
        throw new ForbiddenException(
          'Só quem pediu a exclusão pode cancelá-la; os demais devem recusar o pedido',
        );
      }
      exigir(['EXCLUIR'], alcance);
      const document = await this.decidirPedido(id, pedido, SEM_PEDIDO_DE_EXCLUSAO);
      return { tipo: 'PEDIDO_CANCELADO', document, anterior };
    }
    exigir(['GERENCIAR_LIXEIRA'], alcance);
    // A purga, ou outra restauração, pode ter terminado depois da leitura acima.
    const document = await this.documentRepository.restaurarDaLixeira(id);
    if (document === null) {
      throw new NotFoundException('Documento não encontrado na Lixeira');
    }
    return { tipo: 'RESTAURADO', document, anterior };
  }

  async upload(dto: UploadDocumentData, file: Express.Multer.File): Promise<DocumentoProtocolado> {
    const acesso = await this.contaAtual.acesso(dto.actingUser);
    const { departamentoId } = dto;
    if (!podeNoDestino(acesso, 'PROTOCOLAR', departamentoId)) {
      throw new ForbiddenException('Você não tem permissão para protocolar neste departamento');
    }
    // Antes de guardar o Conteúdo: sem permissão, nada do envio é aproveitado.
    if (abreOuFechaMais(dto) && !podeNoDestino(acesso, 'GERENCIAR_NIVEL_ACESSO', departamentoId)) {
      throw new ForbiddenException(RECUSA.GERENCIAR_NIVEL_ACESSO);
    }
    if (entraEmInativo(acesso, dto.departamentosAdicionais ?? [], [])) {
      throw new BadRequestException(RECUSA_DE_ITEM_NOVO);
    }
    const protocolado = await this.uploadDocumentUseCase.execute(dto, file);
    if (protocolado.jaRegistrado) {
      const { document } = protocolado;
      if (!(await this.alcanceDe([document], dto.actingUser))(document).ve) {
        throw new NotFoundException('Documento não encontrado');
      }
      if (document.excluidoEm) {
        throw new ConflictException('Este documento já foi protocolado e está na Lixeira');
      }
    }
    return protocolado;
  }

  async update(
    id: string,
    data: UpdateDocumentInputData,
    actingUser: JwtPayload,
  ): Promise<Document> {
    const { document: current, alcance } = await this.carregarVisivel(id, actingUser);
    exigir(acoesExigidas(data, current), alcance);
    const pedidos = data.departamentosAdicionais ?? [];
    if (entraEmInativo(await this.contaAtual.acesso(actingUser), pedidos, alcance.liberacoes.departamentosAdicionais)) {
      throw new BadRequestException(RECUSA_DE_ITEM_NOVO);
    }
    if (mudaDeDossie(data, current) && current.dossieId !== null && !alcance.veODossie) {
      throw new ForbiddenException('Só quem vê o dossiê em que este documento está pode tirá-lo de lá');
    }
    const novoDepartamentoId = await this.resolverMudancaDeDepartamento(
      current,
      data.departamentoId,
      actingUser,
    );
    const targetDepartamentoId = novoDepartamentoId ?? current.departamentoId;
    const classificacao = await this.resolverClassificacao(
      current,
      data,
      targetDepartamentoId,
      actingUser,
    );
    if (
      classificacao !== null &&
      (classificacao.classeEfetivaId !== classeEfetivaDe(current) ||
        classificacao.temporalidadeId !== current.temporalidadeId)
    ) {
      // Classificar é atribuir a Classe — a própria ou a de um Dossiê, ao entrar nele ou
      // sair dele — e com ela a versão de Temporalidade fixada.
      exigir(['CLASSIFICAR'], alcance);
    }
    if (
      classificacao !== null &&
      classificacao.temporalidadeId !== current.temporalidadeId &&
      current.fase !== DOCUMENT_FASE.CORRENTE
    ) {
      // A versão de Temporalidade fixada responde pelos prazos já cumpridos: fora da
      // Corrente, só muda por adoção explícita da versão vigente.
      throw new ConflictException(
        'Documento fora da Fase Corrente não pode mudar de classificação',
      );
    }

    const fundamento = resolverFundamento(current.nivelAcesso, data.nivelAcesso ?? current.nivelAcesso, data);

    const perdeuAClasse =
      classificacao?.classeEfetivaId === null && classeEfetivaDe(current) !== null;

    return this.dataSource.transaction(async (manager) => {
      if (novoDepartamentoId !== undefined) await exigirDestinos(manager, [novoDepartamentoId]);
      // Invariante filho ≥ pai: vale ao entrar num Dossiê e, no mesmo Dossiê, se o nível
      // mudar. Lido na transação da escrita, com trava, para não correr com a cascata.
      const dossieAlvoId = data.dossieId !== undefined ? data.dossieId : current.dossieId;
      if (dossieAlvoId && (data.nivelAcesso !== undefined || data.dossieId !== undefined)) {
        const dossieAlvo = await manager.findOne(Dossie, {
          where: { id: dossieAlvoId },
          lock: { mode: 'pessimistic_read' },
        });
        if (dossieAlvo) {
          assertNaoMenosRestritoQueOPai(
            data.nivelAcesso ?? current.nivelAcesso,
            dossieAlvo.nivelAcesso,
            DOCUMENTO_NO_DOSSIE,
          );
        }
      }

      const managesConfidentiality =
        data.nivelAcesso !== undefined ||
        fundamento !== undefined ||
        data.departamentosAdicionais !== undefined ||
        data.accessUserIds !== undefined;

      let nivelAcesso = current.nivelAcesso;
      if (managesConfidentiality) {
        await travarComoLido(manager, current);
        const result = await this.applyConfidentiality.execute(
          {
            documentId: id,
            departamentoId: targetDepartamentoId,
            nivelAtual: current.nivelAcesso,
            requestedNivelAcesso: data.nivelAcesso,
            requestedAdicionais: data.departamentosAdicionais,
            requestedAccessUserIds: data.accessUserIds,
            actingUser,
          },
          manager,
        );
        nivelAcesso = result.nivelAcesso;
      } else if (novoDepartamentoId !== undefined && nivelAcesso === NIVEL_ACESSO.SIGILOSO) {
        await travarComoLido(manager, current);
        await this.applyConfidentiality.aoMudarDeDepartamento(
          { documentId: id, departamentoId: novoDepartamentoId, actingUser },
          manager,
        );
      }

      const updateData: UpdateDocumentData = {
        nome: data.nome,
        descricao: data.descricao,
        validade:
          data.validade !== undefined ? validadeComoData(data.validade) : undefined,
        nivelAcesso: managesConfidentiality ? nivelAcesso : undefined,
        ...fundamento,
        departamentoId: novoDepartamentoId,
        classeId: classificacao?.classeId,
        temporalidadeId: classificacao?.temporalidadeId,
        semClasseDesde: perdeuAClasse ? hojeComoData() : undefined,
        dossieId: data.dossieId,
        isActive: data.isActive,
        destaque: data.destaque,
        exigeCadastro: data.exigeCadastro,
      };

      await manager.update(Document, id, this.stripUndefined(updateData));
      if (novoDepartamentoId !== undefined) {
        // Agora é o dono: a liberação de adicional não pode sobrar se o documento sair de lá.
        await manager.delete(DocumentAccessDepartment, { documentId: id, departamentoId: novoDepartamentoId });
      }
      return manager.findOneOrFail(Document, { where: { id }, relations: DOCUMENT_RELATIONS });
    });
  }

  // Mudar de departamento, ou receber o primeiro: além de `MUDAR_DEPARTAMENTO` no documento, exige
  // protocolar no destino. `undefined` = não muda.
  private async resolverMudancaDeDepartamento(
    current: Document,
    departamentoId: string | undefined,
    actingUser: JwtPayload,
  ): Promise<string | undefined> {
    if (departamentoId === undefined || departamentoId === current.departamentoId) {
      return undefined;
    }
    await this.assertPodeReceberDocumentos(departamentoId, actingUser);
    return departamentoId;
  }

  // O destino de um Documento que muda de departamento, ou recebe o primeiro.
  async assertPodeReceberDocumentos(departamentoId: string, user: JwtPayload): Promise<void> {
    const acesso = await this.contaAtual.acesso(user);
    if (estaInativo(acesso, departamentoId)) {
      throw new BadRequestException(RECUSA_DE_ITEM_NOVO);
    }
    if (!podeNoDestino(acesso, 'PROTOCOLAR', departamentoId)) {
      throw new ForbiddenException('Você não tem permissão para protocolar no departamento de destino');
    }
    if (!(await this.dataSource.manager.existsBy(Department, { id: departamentoId, isActive: true }))) {
      throw new BadRequestException('Departamento não encontrado');
    }
  }

  // Classe e versão de Temporalidade a gravar; `null` = nada muda na classificação.
  // Avulso: Classe própria + versão vigente fixada. Em Dossiê: sem Classe própria, com a
  // versão do Dossiê (a fixada nele ou, enquanto não houver, a vigente da sua Classe).
  // Ao sair do Dossiê sem nova Classe, o documento fica sem Classe (fila).
  private async resolverClassificacao(
    current: Document,
    data: UpdateDocumentInputData,
    departamentoId: string | null,
    user: JwtPayload,
  ): Promise<Classificacao | null> {
    const dossieId = data.dossieId !== undefined ? data.dossieId : current.dossieId;
    const entrandoEmDossie = !!data.dossieId && data.dossieId !== current.dossieId;
    const saindoDoDossie = data.dossieId === null && current.dossieId !== null;
    const mudaDeDepartamento = departamentoId !== current.departamentoId;

    if (mudaDeDepartamento && dossieId !== null && !entrandoEmDossie) {
      throw new BadRequestException(
        'O dossiê fica no departamento atual: tire o documento dele ou escolha um do novo departamento',
      );
    }
    if (data.classeId !== undefined && dossieId !== null) {
      throw new BadRequestException('Documento em Dossiê usa a Classe do Dossiê');
    }
    if (data.classeId !== undefined && data.classeId !== current.classeId) {
      if (departamentoId === null) {
        throw new BadRequestException('Informe o departamento ao classificar o documento');
      }
      const propria = await this.classesService.resolverClassificacao(data.classeId, departamentoId);
      return { ...propria, classeEfetivaId: propria.classeId };
    }
    if (entrandoEmDossie && data.dossieId) {
      if (departamentoId === null) {
        throw new BadRequestException(
          'Informe o departamento do documento antes de vinculá-lo a um dossiê',
        );
      }
      const acesso = await this.contaAtual.acesso(user);
      const dossie = await dossieDeDestino(this.dossieRepo, data.dossieId, departamentoId, acesso);
      return {
        classeId: null,
        temporalidadeId: await temporalidadeDoDossie(dossie, this.classesService),
        classeEfetivaId: dossie.classeId,
      };
    }
    if (saindoDoDossie) {
      return { classeId: null, temporalidadeId: null, classeEfetivaId: null };
    }
    if (mudaDeDepartamento && departamentoId !== null && current.classeId !== null) {
      // Leva a Classe e a versão fixada como estão, se a Classe vale no destino.
      await this.classesService.resolverClassificacao(current.classeId, departamentoId);
    }
    return null;
  }

  // Campo ausente do pedido não vai ao UPDATE (undefined ≠ null, que limpa o campo).
  private stripUndefined<T extends object>(obj: T): Partial<T> {
    const definidos: Partial<T> = { ...obj };
    for (const campo in definidos) {
      if (definidos[campo] === undefined) {
        delete definidos[campo];
      }
    }
    return definidos;
  }

  // Fase só muda por ato humano (transferir, recolher), auditado pelo controller. Nenhum
  // job altera Fase. Os atos de Fase e Temporalidade carregam o documento pela decisão de
  // acesso: sem ver, 404, e sem a permissão, 403, antes de qualquer escrita.
  async transferir(id: string, user: JwtPayload, justificativa?: string): Promise<MudancaDeFase> {
    const document = await this.findOnePara(['TRANSFERIR_RECOLHER'], id, user);
    if (document.temporalidadeId === null) {
      throw new ConflictException(
        `Documento sem ${await this.oQueFaltaParaOPrazo(document)} não pode ser transferido de fase`,
      );
    }
    if (document.fase !== DOCUMENT_FASE.CORRENTE) {
      throw new ConflictException('Documento não está na fase corrente');
    }
    if (!justificativa && !this.cicloDe(document).aptoTransferencia) {
      throw new BadRequestException(
        'Informe a justificativa: o documento ainda não cumpriu o prazo da Fase Corrente',
      );
    }
    return this.mudarFase(document, DOCUMENT_FASE.INTERMEDIARIA);
  }

  // Recolhimento: Intermediária → Permanente, só do avulso que cumpriu os prazos e foi avaliado
  // para guarda permanente. Um Dossiê é avaliado e recolhido inteiro, em lote.
  async recolher(id: string, user: JwtPayload): Promise<MudancaDeFase> {
    const document = await this.findOnePara(['TRANSFERIR_RECOLHER'], id, user);
    if (!document.temporalidade) {
      throw new ConflictException(
        `Documento sem ${await this.oQueFaltaParaOPrazo(document)} não pode ser recolhido`,
      );
    }
    if (document.fase !== DOCUMENT_FASE.INTERMEDIARIA) {
      throw new ConflictException('Só documentos na Fase Intermediária podem ser recolhidos');
    }
    if (document.dossieId !== null) {
      throw new ConflictException('Documento em Dossiê é recolhido com o Dossiê inteiro, em Recolhimento');
    }
    const avaliadoParaGuarda = await this.dataSource.manager.existsBy(Avaliacao, {
      itemTipo: TIPO_ITEM.DOCUMENTO,
      itemId: document.id,
      decisao: DECISAO_AVALIACAO.PERMANENTE,
      substituidaEm: IsNull(),
    });
    if (!avaliadoParaGuarda || !this.cicloDe(document).aguardandoDestinacao) {
      throw new ConflictException(
        'Só documentos com os prazos cumpridos e avaliados para guarda permanente podem ser recolhidos',
      );
    }
    return this.mudarFase(document, DOCUMENT_FASE.PERMANENTE);
  }

  private async mudarFase(document: Document, fase: DocumentFase): Promise<MudancaDeFase> {
    const anterior = { fase: document.fase, faseDesde: toIsoDate(document.faseDesde) };
    const atualizado = await this.documentRepository.update(document.id, {
      fase,
      faseDesde: hojeComoData(),
    });
    return { document: atualizado, anterior };
  }

  // Adotar a versão vigente da Temporalidade é ato explícito (ADR 0003): o Documento fica
  // preso à versão fixada até alguém responder pela troca.
  async adotarTemporalidadeVigente(
    id: string,
    user: JwtPayload,
  ): Promise<AdocaoDeTemporalidade> {
    const document = await this.findOnePara(['EDITAR_DOCUMENTOS'], id, user);
    const classeId = await this.classeAplicada(document);
    if (classeId === null) {
      throw new ConflictException('Documento sem Classe não tem Temporalidade a adotar');
    }
    if (document.fase === DOCUMENT_FASE.PERMANENTE) {
      throw new ConflictException('Documento na Fase Permanente não tem prazos a atualizar');
    }
    const vigenteId = await this.classesService.temporalidadeVigente(classeId);
    if (vigenteId === null) {
      throw new ConflictException('A Classe do documento não tem Temporalidade publicada');
    }
    if (vigenteId === document.temporalidadeId) {
      throw new ConflictException('O documento já está na versão vigente da Temporalidade');
    }
    const anterior = {
      temporalidadeId: document.temporalidadeId,
      temporalidadeVersao: document.temporalidade?.versao ?? null,
    };
    const atualizado = await this.documentRepository.update(id, { temporalidadeId: vigenteId });
    return { document: atualizado, anterior };
  }

  private cicloDe(document: Document): CicloDeVida {
    return calcularCicloDeVida(
      {
        fase: document.fase,
        faseDesde: document.faseDesde,
        dataDocumento: document.dataDocumento,
        dataEncerramento: encerramentoDoDocumento(document),
        // Sempre a versão fixada no Documento, nunca a vigente da Classe.
        temporalidade: document.temporalidade ?? null,
      },
      new Date(),
    );
  }

  // Sem Temporalidade fixada não há prazo: ou falta a Classe, ou a Classe não a tinha publicada.
  private async oQueFaltaParaOPrazo(document: Document): Promise<'Classe' | 'Temporalidade'> {
    return (await this.classeAplicada(document)) === null ? 'Classe' : 'Temporalidade';
  }

  // Avulso: a própria Classe; em Dossiê: a Classe do Dossiê.
  private async classeAplicada(document: Document): Promise<string | null> {
    if (document.dossieId === null) {
      return document.classeId;
    }
    const dossie = await this.dossieRepo.findOne({ where: { id: document.dossieId } });
    return dossie?.classeId ?? null;
  }

  async getDownload(
    id: string,
    user: JwtPayload,
  ): Promise<{ document: Document; stream: NodeJS.ReadableStream }> {
    const document = await this.findOnePara(['BAIXAR'], id, user);
    const stream = await exigirStorage(this.storageService.getStream(document.arquivoChave));
    return { document, stream };
  }

  async getAccessGrants(documentId: string): Promise<LiberacoesDeAcesso> {
    return (await this.liberacoesDe([documentId]))(documentId);
  }

  toResponseDto(
    document: Document,
    grants: LiberacoesDeAcesso = SEM_LIBERACOES,
    exibirCicloDeVida = true,
  ): DocumentResponseDto {
    const { temporalidade } = document;
    if (document.temporalidadeId !== null && !temporalidade) {
      throw new Error(
        `Documento ${document.id} carregado sem a Temporalidade aplicada (temporalidadeId=${document.temporalidadeId})`,
      );
    }

    if (document.dossieId !== null && !document.dossie) {
      throw new Error(
        `Documento ${document.id} carregado sem o Dossiê (dossieId=${document.dossieId})`,
      );
    }
    // Documento em Dossiê não tem Classe própria: vale a do Dossiê.
    const classe = document.dossieId !== null ? (document.dossie?.classe ?? null) : document.classe;

    const ciclo = this.cicloDe(document);

    return new DocumentResponseDto({
      id: document.id,
      nome: document.nome,
      descricao: document.descricao,
      validade: document.validade,
      nivelAcesso: document.nivelAcesso,
      fundamento: document.fundamento,
      fundamentoTexto: document.fundamentoTexto,
      departamentoId: document.departamentoId,
      classeId: classe?.id ?? null,
      classe: classe ? { id: classe.id, codigo: classe.codigo, nome: classe.nome } : null,
      dossieId: document.dossieId,
      numeroProtocolo: document.numeroProtocolo,
      hashSha256: document.hashSha256,
      dataDocumento: document.dataDocumento,
      origem: document.origem,
      tipoDocumentalId: document.tipoDocumentalId ?? null,
      tipoDocumental: tipoDocumentalDe(document),
      interessadoNome: document.interessadoNome,
      interessadoDocumento: document.interessadoDocumento,
      cicloDeVida: exibirCicloDeVida
        ? {
            temporalidadeId: document.temporalidadeId,
            temporalidadeVersao: temporalidade?.versao ?? null,
            destinacao: temporalidade?.destinacao ?? null,
            fase: document.fase,
            faseDesde: document.faseDesde,
            vencimentoCorrente: ciclo.vencimentoCorrente,
            vencimentoIntermediario: ciclo.vencimentoIntermediario,
            aptoTransferencia: ciclo.aptoTransferencia,
            aguardandoDestinacao: ciclo.aguardandoDestinacao,
          }
        : null,
      // Situação só existe no RED; no GED vale a Fase.
      situacao: exibirCicloDeVida ? null : situacaoDoDocumento(encerramentoDoDocumento(document)),
      arquivoNome: document.arquivoNome,
      arquivoMimeType: document.arquivoMimeType,
      arquivoTamanho: document.arquivoTamanho,
      isActive: document.isActive,
      createdAt: document.createdAt,
      updatedAt: document.updatedAt,
      destaque: document.destaque,
      exigeCadastro: document.exigeCadastro,
      departamentosAdicionais: grants.departamentosAdicionais,
      acessoUsuarioIds: grants.acessoUsuarioIds,
      exclusaoPendente: exclusaoPendenteDe(document),
    });
  }
}

// Para quem já vê o Documento: sem uma destas permissões nele, 403.
function exigir(acoes: readonly AcaoNoDocumento[], alcance: AlcanceDoDocumento): void {
  exigirAcoes(acoes, {
    pode: (acao) => alcance.acoes.includes(acao),
    mensagens: RECUSA,
    inativo: alcance.departamentoInativo,
  });
}

// Classe e versão de Temporalidade a gravar no Documento, e a Classe que passa a valer
// para ele (a própria, se avulso; a do Dossiê, se contido).
interface Classificacao {
  readonly classeId: string | null;
  readonly temporalidadeId: string | null;
  readonly classeEfetivaId: string | null;
}

/**
 * Trava o Documento até o fim da transação: duas pessoas mudando quem o abre esperam uma pela outra, e as
 * escolhas das duas não se misturam. Com outro nível ou departamento, o que foi conferido já não vale.
 */
async function travarComoLido(manager: EntityManager, lido: Document): Promise<void> {
  const atual = await manager.findOne(Document, { where: { id: lido.id }, lock: { mode: 'pessimistic_write' } });
  if (!atual) throw new NotFoundException('Documento não encontrado');
  if (atual.nivelAcesso !== lido.nivelAcesso || atual.departamentoId !== lido.departamentoId) {
    throw new ConflictException('Outra pessoa alterou este documento agora. Abra-o de novo antes de salvar.');
  }
}

// Quem abre o Documento, aqui e no portal, e por quê: mudar qualquer um exige gerenciar o Nível de acesso.
const DO_NIVEL_DE_ACESSO: ReadonlySet<string> = new Set([
  'nivelAcesso',
  'fundamento',
  'fundamentoTexto',
  'departamentosAdicionais',
  'accessUserIds',
  // O portal só mostra os ativos.
  'isActive',
  'destaque',
  'exigeCadastro',
] satisfies readonly (keyof UpdateDocumentInputData)[]);

// Mudar só a Classe é classificar, e não editar.
function acoesExigidas(data: UpdateDocumentInputData, atual: Document): readonly AcaoNoDocumento[] {
  const campos = Object.entries(data).flatMap(([campo, valor]) => (valor === undefined ? [] : [campo]));
  const edita = campos.some((campo) => campo !== 'classeId' && !DO_NIVEL_DE_ACESSO.has(campo));
  const mudaDepartamento = data.departamentoId !== undefined && data.departamentoId !== atual.departamentoId;
  return acoesDoPedido(
    [
      [edita || campos.length === 0, 'EDITAR_DOCUMENTOS'],
      [mudaDepartamento, 'MUDAR_DEPARTAMENTO'],
      [campos.some((campo) => DO_NIVEL_DE_ACESSO.has(campo)), 'GERENCIAR_NIVEL_ACESSO'],
    ],
    'CLASSIFICAR',
  );
}

const mudaDeDossie = (data: UpdateDocumentInputData, atual: Document): boolean =>
  data.dossieId !== undefined && data.dossieId !== atual.dossieId;

// Ao Protocolar, o padrão (Restrito, sem liberações) não é escolha de ninguém e não exige nada.
function abreOuFechaMais(data: UploadDocumentData): boolean {
  return (
    (data.nivelAcesso !== undefined && data.nivelAcesso !== NIVEL_ACESSO.RESTRITO) ||
    (data.departamentosAdicionais?.length ?? 0) > 0 ||
    (data.accessUserIds?.length ?? 0) > 0 ||
    data.destaque === true ||
    data.exigeCadastro === true
  );
}

// Classe que vale hoje para o Documento: a própria (avulso) ou a do Dossiê.
function classeEfetivaDe(document: Document): string | null {
  return document.dossieId !== null ? (document.dossie?.classeId ?? null) : document.classeId;
}

// Encerramento que vale para o Documento: o do seu Dossiê ou, com o Dossiê ainda aberto,
// o do Arquivo que o contém (encerrar/reabrir o Dossiê num Arquivo encerrado é recusado).
// Documento avulso não tem encerramento. Mesma regra do SQL do Dashboard.
export function encerramentoDoDocumento(document: Document): Date | null {
  const { dossie } = document;
  if (!dossie) return null;
  if (dossie.arquivoId && dossie.arquivo === undefined) {
    throw new Error(
      `Documento ${document.id} carregado sem o Arquivo do Dossiê (arquivoId=${dossie.arquivoId})`,
    );
  }
  return dossie.dataEncerramento ?? dossie.arquivo?.dataEncerramento ?? null;
}

// Tipo documental do Documento; nulo em documento antigo ("não informado").
function tipoDocumentalDe(document: Document): TipoDocumentalResumo | null {
  if (!document.tipoDocumentalId) return null;
  const { tipoDocumental } = document;
  if (!tipoDocumental) {
    throw new Error(
      `Documento ${document.id} carregado sem o Tipo documental (tipoDocumentalId=${document.tipoDocumentalId})`,
    );
  }
  return { id: tipoDocumental.id, nome: tipoDocumental.nome };
}

export function exclusaoPendenteDe(document: Document): ExclusaoPendenteResponse | null {
  const { exclusaoSolicitadaEm, motivoExclusaoSolicitada } = document;
  if (!exclusaoSolicitadaEm || !motivoExclusaoSolicitada) {
    return null;
  }
  return {
    solicitadaEm: exclusaoSolicitadaEm,
    solicitadaPor: document.exclusaoSolicitadaPor,
    motivo: motivoExclusaoSolicitada,
  };
}

