import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import {
  NIVEL_ACESSO,
  DESTINACAO_FINAL,
  Document,
  DOCUMENT_FASE,
  MODO_USO,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Dossie,
} from '@ged/database';
import type { DocumentFase, NivelAcesso } from '@ged/database';
import { FILTRO_VALIDADE } from '@ged/types';
import type { DocumentosIndicadoresDto, JwtPayload } from '@ged/types';
import { STORAGE_SERVICE } from '../storage/interfaces/storage.interface';
import type { IStorageService } from '../storage/interfaces/storage.interface';
import { exigirStorage } from '../storage/storage-indisponivel';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { ClassesService } from '../classes/classes.service';
import { ModoUsoService } from '../modo-uso/modo-uso.service';
import { hojeComoData } from '../../common/datas/data-civil';
import { USER_PERMISSIONS_SERVICE } from '../../common/guards/permissions.guard';
import type { IPermissionChecker } from '../../common/guards/permissions.guard';
import { assertPodeClassificar } from './authorization/can-classify';
import { podeAlterarDocumento, resolveAccessScope } from './access-scope';
import { validadeComoData } from './validade';
import {
  DOCUMENTO_NO_DOSSIE,
  NIVEIS_CONFIDENCIAIS,
  assertNaoMenosRestritoQueOPai,
} from '../nivel-acesso/nivel-acesso';
import type { AccessScope } from './access-scope';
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
import { calcularCicloDeVida, situacaoDoDocumento } from './ciclo-de-vida';
import { assertDossieRecebeDocumentos, temporalidadeDoDossie } from './temporalidade-do-dossie';
import {
  DOCUMENT_RELATIONS,
  DOCUMENT_REPOSITORY,
} from './interfaces/document-repository.interface';
import type {
  IDocumentRepository,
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

// Liberações individuais de acesso do Documento (departamentos e usuários).
export interface LiberacoesDeAcesso {
  readonly acessoDepartamentoIds: string[];
  readonly acessoUsuarioIds: string[];
}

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
export interface UpdateDocumentInputData {
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly validade?: string | null;
  readonly nivelAcesso?: NivelAcesso;
  // Só para documento sem departamento (não classificado): o departamento é adotado.
  readonly departamentoId?: string;
  // Classe própria — só para documento avulso; em Dossiê vale a Classe do Dossiê.
  readonly classeId?: string;
  readonly dossieId?: string | null;
  readonly isActive?: boolean;
  readonly destaque?: boolean;
  readonly exigeCadastro?: boolean;
  readonly accessDepartamentoIds?: string[];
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
    private readonly userDepartmentsService: UserDepartmentsService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly applyConfidentiality: ApplyDocumentConfidentialityUseCase,
    private readonly modoUsoService: ModoUsoService,
    @Inject(USER_PERMISSIONS_SERVICE)
    private readonly permissionChecker: IPermissionChecker,
  ) {}

  // No RED, respostas de Documento omitem Fase, prazos e Destinação. Consultado uma vez por
  // requisição e repassado a `toResponseDto`.
  async exibeCicloDeVida(): Promise<boolean> {
    return this.modoUsoService.permite([MODO_USO.GED]);
  }

  // Não vaza existência: usuário sem acesso recebe 404 (igual a documento inexistente).
  private async assertCanAccess(document: Document, user: JwtPayload): Promise<void> {
    const scope = await resolveAccessScope(user, this.userDepartmentsService);
    if (scope === null) {
      return;
    }
    if (await this.canAccessWithScope(document, scope)) {
      return;
    }
    throw new NotFoundException('Documento não encontrado');
  }

  private async canAccessWithScope(document: Document, scope: AccessScope): Promise<boolean> {
    if (document.nivelAcesso === NIVEL_ACESSO.PUBLICO) {
      return true;
    }
    if (document.nivelAcesso === NIVEL_ACESSO.RESTRITO) {
      const { departamentoId } = document;
      if (departamentoId !== null && scope.userDepartamentoIds.includes(departamentoId)) {
        return true;
      }
      // Documento não classificado (sem departamento): só o próprio autor do upload
      // enxerga, até a classificação — espelha o ramo NULL de accessScopeSqlFragment.
      if (departamentoId === null && document.criadoPor === scope.userId) {
        return true;
      }
      return this.documentAccessDepartmentRepo.exists({
        where: { documentId: document.id, departamentoId: In([...scope.userDepartamentoIds]) },
      });
    }
    // SIGILOSO
    return this.documentAccessUserRepo.exists({
      where: { documentId: document.id, usuarioId: scope.userId },
    });
  }

  // Nota: um usuário sem NENHUM departamento ainda pode enxergar documentos PUBLICO ou
  // SIGILOSO liberados individualmente para ele — por isso não há mais um atalho que
  // retorna página vazia quando userDepartamentoIds está vazio (isso só era correto sob o
  // modelo antigo, restrito a departamento). A query sempre é executada, e o repositório
  // avalia PUBLICO/SIGILOSO de forma independente de userDepartamentoIds estar vazio.
  async findAll(filter: DocumentQueryFilter, user: JwtPayload): Promise<PaginatedDocuments> {
    return this.documentRepository.findAll(await this.filtroComAcesso(filter, user));
  }

  // Totais gerais dos filtros da lista (ver DocumentosIndicadoresDto): cada um é a contagem do
  // filtro que a lista recebe quando o usuário o escolhe, então um nunca diverge da outra.
  async indicadores(
    filter: DocumentQueryFilter,
    user: JwtPayload,
  ): Promise<DocumentosIndicadoresDto> {
    const filtro = await this.filtroComAcesso(filter, user);
    const { departamentoId, incluirSemDepartamento, semDossie, accessScope } = filtro;
    const [validos, vencidos, confidenciais, comClasse] = await Promise.all([
      this.documentRepository.count({ ...filtro, validade: FILTRO_VALIDADE.VALIDOS }),
      this.documentRepository.count({ ...filtro, validade: FILTRO_VALIDADE.VENCIDOS }),
      this.documentRepository.count({ ...filtro, nivelAcesso: NIVEIS_CONFIDENCIAIS }),
      this.documentRepository.count({
        departamentoId,
        incluirSemDepartamento,
        semDossie,
        accessScope,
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

  // Valida os filtros e acrescenta o escopo de leitura do usuário: lista e indicadores.
  private async filtroComAcesso(
    filter: DocumentQueryFilter,
    user: JwtPayload,
  ): Promise<DocumentQueryFilter> {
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
    const accessScope = await resolveAccessScope(user, this.userDepartmentsService);
    return { ...filter, accessScope };
  }

  // Quais documentos da lista o usuário pode alterar, com o escopo lido uma vez só.
  async alteravelPor(user: JwtPayload): Promise<(document: Document) => boolean> {
    const scope = await resolveAccessScope(user, this.userDepartmentsService);
    return (document) => podeAlterarDocumento(document, scope);
  }

  // Não verifica acesso: quem chama já carregou o documento com `findOne`.
  nomesDoDocumento(id: string): Promise<NomesDoDocumento> {
    return this.documentRepository.findNomes(id);
  }

  // Visibilidade: fora do escopo de leitura do usuário, ou na Lixeira, 404 — igual a
  // documento inexistente.
  async findOne(id: string, user: JwtPayload): Promise<Document> {
    const document = await this.documentRepository.findById(id);
    if (!document || document.excluidoEm !== null) {
      throw new NotFoundException('Documento não encontrado');
    }
    await this.assertCanAccess(document, user);
    return document;
  }

  // Carrega o documento para uma escrita do usuário: exige leitura (Sigiloso sem grant →
  // 404) E escopo de escrita (ver podeAlterarDocumento; Público ou grant de outro
  // departamento → 404).
  async findOneParaAlterar(id: string, user: JwtPayload): Promise<Document> {
    const document = await this.documentRepository.findById(id);
    if (!document || document.excluidoEm !== null) {
      throw new NotFoundException('Documento não encontrado');
    }
    await this.assertPodeAlterar(document, user, 'Documento não encontrado');
    return document;
  }

  // Portão de escrita: leitura E escrita no mesmo escopo (resolvido uma vez); fora de
  // qualquer um, 404 com a mensagem do caso.
  private async assertPodeAlterar(
    document: Document,
    user: JwtPayload,
    mensagem: string,
  ): Promise<void> {
    const scope = await resolveAccessScope(user, this.userDepartmentsService);
    if (scope === null) return;
    if (!podeAlterarDocumento(document, scope) || !(await this.canAccessWithScope(document, scope))) {
      throw new NotFoundException(mensagem);
    }
  }

  async findAllNaLixeira(
    filter: FiltroDeExclusao,
    user: JwtPayload,
  ): Promise<PaginatedDocuments> {
    const accessScope = await resolveAccessScope(user, this.userDepartmentsService);
    // Só o que o usuário pode restaurar: leitura E escrita.
    return this.documentRepository.findAll({
      ...filter,
      lixeira: true,
      somenteAlteraveis: true,
      accessScope,
    });
  }

  // Pedidos de exclusão que o usuário pode decidir: leitura E escrita, como na Lixeira.
  async findAllComExclusaoPendente(
    filter: FiltroDeExclusao,
    user: JwtPayload,
  ): Promise<PaginatedDocuments> {
    const accessScope = await resolveAccessScope(user, this.userDepartmentsService);
    return this.documentRepository.findAll({
      ...filter,
      exclusaoPendente: true,
      somenteAlteraveis: true,
      accessScope,
    });
  }

  // Exclusão direta (RED): o Documento vai para a Lixeira. No GED a rota é recusada pela
  // política de modo — lá a exclusão passa pelo pedido aprovado (#44), que termina no mesmo
  // `enviarParaLixeira`.
  async excluir(id: string, motivo: string, user: JwtPayload): Promise<Document> {
    const document = await this.findOneParaAlterar(id, user);
    return this.enviarParaLixeira(document, motivo, user.sub);
  }

  // Operação única de envio à Lixeira (exclusão direta e exclusão aprovada). Não verifica
  // escopo — quem chama já carregou o documento com `findOneParaAlterar`. Não toca o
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
    const document = await this.findOneParaAlterar(id, user);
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
    const anterior = await this.findOneParaAlterar(id, user);
    const pedido = exclusaoPendenteDe(anterior);
    if (pedido === null) {
      throw new ConflictException('O documento não tem pedido de exclusão pendente');
    }
    if (pedido.solicitadaPor === user.sub) {
      throw new ForbiddenException('O pedido de exclusão deve ser decidido por outro usuário');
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
    // Mesmo portão de findOneParaAlterar (o Documento pode estar na Lixeira).
    await this.assertPodeAlterar(anterior, user, 'Documento não encontrado na Lixeira');
    if (pedido !== null) {
      // Segregação de funções: só o solicitante desiste do próprio pedido; os demais
      // decidem pela recusa (permissão de aprovar exclusão + motivo).
      if (pedido.solicitadaPor !== user.sub) {
        throw new ForbiddenException(
          'Só quem pediu a exclusão pode cancelá-la; os demais devem recusar o pedido',
        );
      }
      const document = await this.decidirPedido(id, pedido, SEM_PEDIDO_DE_EXCLUSAO);
      return { tipo: 'PEDIDO_CANCELADO', document, anterior };
    }
    // A purga, ou outra restauração, pode ter terminado depois da leitura acima.
    const document = await this.documentRepository.restaurarDaLixeira(id);
    if (document === null) {
      throw new NotFoundException('Documento não encontrado na Lixeira');
    }
    return { tipo: 'RESTAURADO', document, anterior };
  }

  async upload(dto: UploadDocumentData, file: Express.Multer.File): Promise<DocumentoProtocolado> {
    const scope = await resolveAccessScope(dto.actingUser, this.userDepartmentsService);
    // Upload "só repositório": sem departamento informado não há escopo a validar. O
    // controle de acesso volta na classificação (PATCH), e a visibilidade até lá é
    // dada por criado_por (ver access-scope.ts).
    if (
      scope !== null &&
      dto.departamentoId !== undefined &&
      !scope.userDepartamentoIds.includes(dto.departamentoId)
    ) {
      throw new ForbiddenException('Você não tem acesso a este departamento');
    }
    const protocolado = await this.uploadDocumentUseCase.execute(dto, file);
    if (protocolado.jaRegistrado) {
      const { document } = protocolado;
      await this.assertCanAccess(document, dto.actingUser);
      if (document.excluidoEm) {
        throw new ConflictException(
          `Este documento já foi protocolado (${document.numeroProtocolo}) e está na Lixeira`,
        );
      }
    }
    return protocolado;
  }

  async update(
    id: string,
    data: UpdateDocumentInputData,
    actingUser: JwtPayload,
  ): Promise<Document> {
    const current = await this.findOneParaAlterar(id, actingUser);
    const departamentoAdotado = await this.resolverDepartamentoAdotado(
      current,
      data.departamentoId,
      actingUser,
    );
    const targetDepartamentoId = departamentoAdotado ?? current.departamentoId;
    const classificacao = await this.resolverClassificacao(current, data, targetDepartamentoId);
    if (
      classificacao !== null &&
      (classificacao.classeEfetivaId !== classeEfetivaDe(current) ||
        classificacao.temporalidadeId !== current.temporalidadeId)
    ) {
      // Classificar é atribuir a Classe — a própria ou a de um Dossiê, ao entrar nele ou
      // sair dele — e com ela a versão de Temporalidade fixada.
      await assertPodeClassificar(actingUser, this.permissionChecker);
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

    const perdeuAClasse =
      classificacao?.classeEfetivaId === null && classeEfetivaDe(current) !== null;

    return this.dataSource.transaction(async (manager) => {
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
        data.accessDepartamentoIds !== undefined ||
        data.accessUserIds !== undefined;

      let nivelAcesso = current.nivelAcesso;
      if (managesConfidentiality) {
        // If the level itself isn't part of this request (only grants are being touched —
        // e.g. adding a user to an already-SIGILOSO document's access list), fall back to
        // the document's CURRENT level rather than leaving it undefined. Leaving it undefined
        // would resolve to RESTRITO inside the use-case and silently wipe the existing grants
        // instead of updating them (see Global Constraints).
        const result = await this.applyConfidentiality.execute(
          {
            documentId: id,
            requestedNivelAcesso: data.nivelAcesso ?? current.nivelAcesso,
            requestedAccessDepartamentoIds: data.accessDepartamentoIds,
            requestedAccessUserIds: data.accessUserIds,
            actingUser,
          },
          manager,
        );
        nivelAcesso = result.nivelAcesso;
      }

      const updateData: UpdateDocumentData = {
        nome: data.nome,
        descricao: data.descricao,
        validade:
          data.validade !== undefined ? validadeComoData(data.validade) : undefined,
        nivelAcesso: managesConfidentiality ? nivelAcesso : undefined,
        departamentoId: departamentoAdotado,
        classeId: classificacao?.classeId,
        temporalidadeId: classificacao?.temporalidadeId,
        semClasseDesde: perdeuAClasse ? hojeComoData() : undefined,
        dossieId: data.dossieId,
        isActive: data.isActive,
        destaque: data.destaque,
        exigeCadastro: data.exigeCadastro,
      };

      await manager.update(Document, id, this.stripUndefined(updateData));
      return manager.findOneOrFail(Document, { where: { id }, relations: DOCUMENT_RELATIONS });
    });
  }

  // Documento já com departamento não muda de departamento; sem departamento (upload "só
  // repositório"), adota o informado — dentro do escopo do usuário, como no upload.
  private async resolverDepartamentoAdotado(
    current: Document,
    departamentoId: string | undefined,
    actingUser: JwtPayload,
  ): Promise<string | undefined> {
    if (departamentoId === undefined || departamentoId === current.departamentoId) {
      return undefined;
    }
    if (current.departamentoId !== null) {
      throw new BadRequestException('O departamento do documento não pode ser alterado');
    }
    const scope = await resolveAccessScope(actingUser, this.userDepartmentsService);
    if (scope !== null && !scope.userDepartamentoIds.includes(departamentoId)) {
      throw new ForbiddenException('Você não tem acesso a este departamento');
    }
    return departamentoId;
  }

  // Classe e versão de Temporalidade a gravar; `null` = nada muda na classificação.
  // Avulso: Classe própria + versão vigente fixada. Em Dossiê: sem Classe própria, com a
  // versão do Dossiê (a fixada nele ou, enquanto não houver, a vigente da sua Classe).
  // Ao sair do Dossiê sem nova Classe, o documento fica sem Classe (fila).
  private async resolverClassificacao(
    current: Document,
    data: UpdateDocumentInputData,
    departamentoId: string | null,
  ): Promise<Classificacao | null> {
    const dossieId = data.dossieId !== undefined ? data.dossieId : current.dossieId;
    const entrandoEmDossie = !!data.dossieId && data.dossieId !== current.dossieId;
    const saindoDoDossie = data.dossieId === null && current.dossieId !== null;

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
      const dossie = await this.dossieRepo.findOne({ where: { id: data.dossieId } });
      if (!dossie) {
        throw new BadRequestException('Dossiê não encontrado');
      }
      if (dossie.departamentoId !== departamentoId) {
        throw new BadRequestException(
          'O dossiê deve pertencer ao mesmo departamento do documento',
        );
      }
      assertDossieRecebeDocumentos(dossie);
      return {
        classeId: null,
        temporalidadeId: await temporalidadeDoDossie(dossie, this.classesService),
        classeEfetivaId: dossie.classeId,
      };
    }
    if (saindoDoDossie) {
      return { classeId: null, temporalidadeId: null, classeEfetivaId: null };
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
  // job altera Fase. Os atos de Fase e Temporalidade carregam o documento no escopo de
  // acesso do usuário: fora dele, 404 antes de qualquer escrita.
  async transferir(id: string, user: JwtPayload): Promise<MudancaDeFase> {
    const document = await this.findOneParaAlterar(id, user);
    if (document.temporalidadeId === null) {
      throw new ConflictException(
        `Documento sem ${await this.oQueFaltaParaOPrazo(document)} não pode ser transferido de fase`,
      );
    }
    if (document.fase !== DOCUMENT_FASE.CORRENTE) {
      throw new ConflictException('Documento não está na fase corrente');
    }
    return this.mudarFase(document, DOCUMENT_FASE.INTERMEDIARIA);
  }

  // Recolhimento: Intermediária → Permanente, só para Destinação Guarda permanente (da
  // versão de Temporalidade fixada no Documento).
  async recolher(id: string, user: JwtPayload): Promise<MudancaDeFase> {
    const document = await this.findOneParaAlterar(id, user);
    if (!document.temporalidade) {
      throw new ConflictException(
        `Documento sem ${await this.oQueFaltaParaOPrazo(document)} não pode ser recolhido`,
      );
    }
    if (document.fase !== DOCUMENT_FASE.INTERMEDIARIA) {
      throw new ConflictException('Só documentos na Fase Intermediária podem ser recolhidos');
    }
    if (document.temporalidade.destinacao !== DESTINACAO_FINAL.GUARDA_PERMANENTE) {
      throw new ConflictException(
        'Só documentos de Destinação Guarda permanente podem ser recolhidos',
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
    const document = await this.findOneParaAlterar(id, user);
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
    // findOne(id, user) já aplica assertCanAccess — download herda o mesmo escopo.
    const document = await this.findOne(id, user);
    const stream = await exigirStorage(this.storageService.getStream(document.arquivoChave));
    return { document, stream };
  }

  async getAccessGrants(documentId: string): Promise<LiberacoesDeAcesso> {
    const [departmentGrants, userGrants] = await Promise.all([
      this.documentAccessDepartmentRepo.find({ where: { documentId } }),
      this.documentAccessUserRepo.find({ where: { documentId } }),
    ]);
    return {
      acessoDepartamentoIds: departmentGrants.map((g) => g.departamentoId),
      acessoUsuarioIds: userGrants.map((g) => g.usuarioId),
    };
  }

  toResponseDto(
    document: Document,
    grants: LiberacoesDeAcesso = {
      acessoDepartamentoIds: [],
      acessoUsuarioIds: [],
    },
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

    const dataEncerramento = encerramentoDoDocumento(document);
    const ciclo = calcularCicloDeVida(
      {
        fase: document.fase,
        faseDesde: document.faseDesde,
        dataDocumento: document.dataDocumento,
        dataEncerramento,
        // Sempre a versão fixada no Documento, nunca a vigente da Classe.
        temporalidade: temporalidade ?? null,
      },
      new Date(),
    );

    return new DocumentResponseDto({
      id: document.id,
      nome: document.nome,
      descricao: document.descricao,
      validade: document.validade,
      nivelAcesso: document.nivelAcesso,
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
      situacao: exibirCicloDeVida ? null : situacaoDoDocumento(dataEncerramento),
      arquivoNome: document.arquivoNome,
      arquivoMimeType: document.arquivoMimeType,
      arquivoTamanho: document.arquivoTamanho,
      isActive: document.isActive,
      createdAt: document.createdAt,
      updatedAt: document.updatedAt,
      destaque: document.destaque,
      exigeCadastro: document.exigeCadastro,
      acessoDepartamentoIds: grants.acessoDepartamentoIds,
      acessoUsuarioIds: grants.acessoUsuarioIds,
      exclusaoPendente: exclusaoPendenteDe(document),
    });
  }
}

// Classe e versão de Temporalidade a gravar no Documento, e a Classe que passa a valer
// para ele (a própria, se avulso; a do Dossiê, se contido).
interface Classificacao {
  readonly classeId: string | null;
  readonly temporalidadeId: string | null;
  readonly classeEfetivaId: string | null;
}

// Classe que vale hoje para o Documento: a própria (avulso) ou a do Dossiê.
function classeEfetivaDe(document: Document): string | null {
  return document.dossieId !== null ? (document.dossie?.classeId ?? null) : document.classeId;
}

// Encerramento que vale para o Documento: o do seu Dossiê ou, com o Dossiê ainda aberto,
// o do Arquivo que o contém (encerrar/reabrir o Dossiê num Arquivo encerrado é recusado).
// Documento avulso não tem encerramento. Mesma regra do SQL do Dashboard.
function encerramentoDoDocumento(document: Document): Date | null {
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

