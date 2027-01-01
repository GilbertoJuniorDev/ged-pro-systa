import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { Agent } from 'http';
import { Readable } from 'stream';
import * as request from 'supertest';
import {
  Arquivo,
  ArquivoDepartment,
  AuditLog,
  Classe,
  Department,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Dossie,
  MODO_USO,
  Perfil,
  Temporalidade,
  TipoDocumental,
  User,
  UserDepartment,
} from '@ged/database';
import { CABECALHO_DEPARTAMENTO_ATIVO, type CodigoPermissao, type Escopo, type TipoDeAcesso } from '@ged/types';
import { AllExceptionsFilter } from '@/common/filters/all-exceptions.filter';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { configurarHttp } from '@/config/configurar-http';
import { AcessoModule } from '@/modules/acesso/acesso.module';
import { AuditLogsController } from '@/modules/audit-logs/audit-logs.controller';
import { AuditLogsRepository, type AuditLogFilter } from '@/modules/audit-logs/audit-logs.repository';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import type { CreateAuditLogData } from '@/modules/audit-logs/dto/create-audit-log.dto';
import { PessoasNaAuditoria } from '@/modules/audit-logs/pessoas-na-auditoria';
import { SigilososNaAuditoria } from '@/modules/audit-logs/sigilosos-na-auditoria';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { CLASSE_REPOSITORY, ClassesService } from '@/modules/classes/classes.service';
import { TEMPORALIDADE_REPOSITORY } from '@/modules/classes/temporalidades.service';
import { DocumentsController } from '@/modules/documents/documents.controller';
import { DocumentsService } from '@/modules/documents/documents.service';
import { OpcoesDeAcessoController } from '@/modules/documents/opcoes-de-acesso.controller';
import { OpcoesDeAcessoService } from '@/modules/documents/opcoes-de-acesso.service';
import {
  DOCUMENT_RELATIONS,
  DOCUMENT_REPOSITORY,
  type ConsultaDeDocumentos,
  type UpdateDocumentData,
} from '@/modules/documents/interfaces/document-repository.interface';
import { PROTOCOLO_REPOSITORY } from '@/modules/documents/protocolo/protocolo.repository';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import { ArquivosController } from '@/modules/arquivos/arquivos.controller';
import { ARQUIVO_REPOSITORY, ArquivosService } from '@/modules/arquivos/arquivos.service';
import { CreateArquivoUseCase } from '@/modules/arquivos/use-cases/create-arquivo.use-case';
import { ClassificarDocumentosController } from '@/modules/classificar-documentos/classificar-documentos.controller';
import { ClassificarDocumentosService } from '@/modules/classificar-documentos/classificar-documentos.service';
import { ClassificarEmLoteUseCase } from '@/modules/classificar-documentos/use-cases/classificar-em-lote.use-case';
import { AtosController } from '@/modules/gestao-documental/atos/atos.controller';
import { AtosService } from '@/modules/gestao-documental/atos/atos.service';
import { AvaliacaoController } from '@/modules/gestao-documental/avaliacao/avaliacao.controller';
import { AvaliacaoService } from '@/modules/gestao-documental/avaliacao/avaliacao.service';
import { ConteudosEliminadosService } from '@/modules/gestao-documental/eliminacao/conteudos-eliminados.service';
import { EXECUCAO_DE_ELIMINACAO, ExecutarListagemUseCase } from '@/modules/gestao-documental/eliminacao/executar-listagem.use-case';
import { EliminacaoController } from '@/modules/gestao-documental/eliminacao/eliminacao.controller';
import { EliminacaoService } from '@/modules/gestao-documental/eliminacao/eliminacao.service';
import { ConfiguracaoDaAvaliacaoService } from '@/modules/company/avaliacao/configuracao-da-avaliacao.service';
import { ITENS_DA_GESTAO_REPOSITORY, type ConsultaDeItens } from '@/modules/gestao-documental/itens/itens-da-gestao.repository';
import { NumeracaoRepository } from '@/modules/gestao-documental/numeracao.repository';
import { ItensDaGestaoService } from '@/modules/gestao-documental/itens/itens-da-gestao.service';
import { DashboardController } from '@/modules/dashboard/dashboard.controller';
import { DashboardService } from '@/modules/dashboard/dashboard.service';
import { DASHBOARD_REPOSITORY } from '@/modules/dashboard/interfaces/dashboard-repository.interface';
import { DossiesController } from '@/modules/dossies/dossies.controller';
import { DOSSIE_REPOSITORY, DossiesService } from '@/modules/dossies/dossies.service';
import { ErrorLogsService } from '@/modules/error-logs/error-logs.service';
import { EnderecamentoService } from '@/modules/enderecamento/enderecamento.service';
import { ModoUsoGuard } from '@/modules/modo-uso/modo-uso.guard';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { AtualizarArquivoUseCase } from '@/modules/arquivos/use-cases/atualizar-arquivo.use-case';
import { AtualizarDossieUseCase } from '@/modules/dossies/use-cases/atualizar-dossie.use-case';
import { NivelAcessoCascataService } from '@/modules/nivel-acesso/nivel-acesso-cascata.service';
import { STORAGE_SERVICE } from '@/modules/storage/interfaces/storage.interface';
import { SubscriptionService } from '@/modules/subscription/subscription.service';
import { TiposDocumentaisService } from '@/modules/tipos-documentais/tipos-documentais.service';
import { CASOS_DE_ARQUIVO, CASOS_DE_DOSSIE } from '../fixtures/acesso-aos-arquivos-e-dossies';
import {
  CASOS,
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  idDoAtivo,
  idDoDocumento,
  permissoesPorDepartamento,
  pessoa,
  type NomeDaPessoa,
} from '../fixtures/acesso-aos-documentos';
import { ArquivosEmMemoria, DossiesEmMemoria, arquivoAberto, criarArquivoEm, dossieAberto } from './acervo.fakes';
import { BancoFalso } from './banco.fakes';
import { DashboardVazio } from './dashboard.fakes';

/** O Tipo documental dos envios de teste. */
export const TIPO_DOCUMENTAL_ID = '44444444-4444-4444-8444-444444444444';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';

/**
 * As rotas de Documentos, Dossiês, Arquivos, Classificar e Dashboard, com toda a decisão de produção e os dados do gabarito
 * (`fixtures/acesso-aos-documentos.ts`) em memória. Listas e totais são SQL: provam-se em `test/db`.
 */
export class AppDeDocumentos {
  readonly banco = new BancoFalso();
  /** Cada registro que a API gravou, como ela o mandou. */
  readonly auditoria = jest.fn();
  readonly guardar = jest.fn((_dados: unknown) => Promise.resolve({ chave: 'segredo/novo.pdf', tamanho: 8 }));
  readonly descartar = jest.fn(() => Promise.resolve());
  /** O que as listas e os totais de Documentos e da Gestão documental pediram ao repositório. */
  readonly consultas = jest.fn<undefined, [ConsultaDeDocumentos | ConsultaDeItens]>();
  /** O que o repositório devolve nas listas de Documentos: quais são, só o Postgres prova. */
  listados: readonly Document[] = [];
  readonly dashboard = new DashboardVazio();
  modoUso: 'RED' | 'GED' = MODO_USO.GED;
  private app: NestExpressApplication | undefined;
  private endereco = '';
  // As mesmas conexões servem a todos os pedidos: as matrizes fazem milhares, e cada uma nova gasta uma porta.
  private readonly conexoes = new Agent({ keepAlive: true });
  private protocolos = 0;

  async iniciar(): Promise<void> {
    const { banco } = this;
    const daClasse = (classeId: string) =>
      banco.linhas(Temporalidade).filter((t) => t.classeId === classeId).sort((a, b) => b.versao - a.versao);
    const atualizar = async (id: string, dados: UpdateDocumentData): Promise<Document> => {
      await banco.manager.update(Document, id, dados);
      return banco.manager.findOneOrFail(Document, { where: { id }, relations: DOCUMENT_RELATIONS });
    };
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET, TRUST_PROXY: false })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
        {
          module: class BancoModule {},
          global: true,
          providers: [{ provide: getDataSourceToken(), useValue: banco.dataSource }],
          exports: [getDataSourceToken()],
        },
        AcessoModule,
      ],
      // Antes de DocumentsController, para não cair em `:id`.
      controllers: [
        OpcoesDeAcessoController,
        DocumentsController,
        ClassificarDocumentosController,
        AvaliacaoController,
        AtosController,
        EliminacaoController,
        DossiesController,
        ArquivosController,
        DashboardController,
        AuditLogsController,
      ],
      providers: [
        DashboardService,
        { provide: DASHBOARD_REPOSITORY, useValue: this.dashboard },
        { provide: SubscriptionService, useValue: { findSingletonOrNull: () => Promise.resolve(null) } },
        DocumentsService,
        OpcoesDeAcessoService,
        UploadDocumentUseCase,
        ApplyDocumentConfidentialityUseCase,
        ClassesService,
        ClassificarDocumentosService,
        ClassificarEmLoteUseCase,
        AvaliacaoService,
        AtosService,
        EliminacaoService,
        ConfiguracaoDaAvaliacaoService,
        ExecutarListagemUseCase,
        ConteudosEliminadosService,
        { provide: EXECUCAO_DE_ELIMINACAO, useValue: false },
        NumeracaoRepository,
        ItensDaGestaoService,
        {
          // Quais são os itens, e os atos sobre eles, só o Postgres prova: `test/db`.
          provide: ITENS_DA_GESTAO_REPOSITORY,
          useValue: {
            pagina: (consulta: ConsultaDeItens) => {
              this.consultas(consulta);
              return Promise.resolve({ itens: [], total: 0, page: 1, limit: 20 });
            },
            visiveisNoRetrato: () => Promise.resolve(new Set()),
          },
        },
        DossiesService,
        ArquivosService,
        AtualizarArquivoUseCase,
        AtualizarDossieUseCase,
        NivelAcessoCascataService,
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: ModoUsoGuard },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        { provide: ErrorLogsService, useValue: { log: () => Promise.resolve() } },
        {
          provide: DOCUMENT_REPOSITORY,
          useValue: {
            findAll: (consulta: ConsultaDeDocumentos) => {
              this.consultas(consulta);
              return Promise.resolve({ data: this.listados, total: this.listados.length, page: 1, limit: 20 });
            },
            count: (consulta: ConsultaDeDocumentos) => {
              this.consultas(consulta);
              return Promise.resolve(0);
            },
            findById: (id: string) => banco.manager.findOne(Document, { where: { id }, relations: DOCUMENT_RELATIONS }),
            findNomes: () => Promise.resolve({ departamentoNome: null, protocoladoPor: null }),
            update: atualizar,
            // As duas escritas condicionais, sem a corrida: ela se prova no Postgres.
            atualizarSePedidoPendente: (id: string, _pedido: unknown, dados: UpdateDocumentData) => atualizar(id, dados),
            restaurarDaLixeira: (id: string) =>
              atualizar(id, { excluidoEm: null, motivoExclusao: null, excluidoPor: null }),
          },
        },
        {
          provide: DOSSIE_REPOSITORY,
          useValue: new DossiesEmMemoria(banco),
        },
        { provide: ARQUIVO_REPOSITORY, useValue: new ArquivosEmMemoria(banco) },
        { provide: CreateArquivoUseCase, useValue: { execute: criarArquivoEm(banco) } },
        { provide: EnderecamentoService, useValue: { assertExiste: () => Promise.resolve() } },
        {
          provide: STORAGE_SERVICE,
          useValue: {
            save: (dados: unknown) => this.guardar(dados),
            getStream: () => Promise.resolve(Readable.from(['conteudo'])),
            delete: () => this.descartar(),
          },
        },
        {
          provide: CLASSE_REPOSITORY,
          useValue: {
            findById: (id: string) => Promise.resolve(banco.linhas(Classe).find((c) => c.id === id) ?? null),
            countFilhas: () => Promise.resolve(0),
          },
        },
        { provide: TEMPORALIDADE_REPOSITORY, useValue: { findByClasse: (id: string) => Promise.resolve(daClasse(id)) } },
        { provide: PROTOCOLO_REPOSITORY, useValue: { proximaSequencia: () => Promise.resolve(++this.protocolos) } },
        ...[Department, Dossie, DocumentAccessDepartment, DocumentAccessUser].map((entidade) => ({
          provide: getRepositoryToken(entidade),
          useValue: banco.repositorio<object>(entidade),
        })),
        {
          provide: ModoUsoService,
          useValue: {
            permite: (modos: readonly string[]) => Promise.resolve(modos.includes(this.modoUso)),
            obterModoAtual: () => Promise.resolve({ modoUso: this.modoUso }),
          },
        },
        { provide: TiposDocumentaisService, useValue: { assertSelecionavel: () => Promise.resolve() } },
        AuditLogsService,
        SigilososNaAuditoria,
        PessoasNaAuditoria,
        {
          provide: AuditLogsRepository,
          useValue: {
            create: async (dados: CreateAuditLogData) => {
              await this.auditoria(dados);
              return this.registro(dados);
            },
            findAll: (filtro: AuditLogFilter) => Promise.resolve(this.registros(filtro)),
          },
        },
      ],
    }).compile();
    this.app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configurarHttp(this.app);
    await this.app.listen(0, '127.0.0.1');
    this.endereco = await this.app.getUrl();
  }

  async encerrar(): Promise<void> {
    this.conexoes.destroy();
    await this.app?.close();
  }

  /** O gabarito de volta ao começo: departamentos, pessoas com os perfis delas e Documentos. */
  repor(): void {
    const { banco } = this;
    banco.limpar();
    this.modoUso = MODO_USO.GED;
    this.auditoria.mockClear();
    this.consultas.mockClear();
    this.dashboard.filtros.length = 0;
    this.guardar.mockClear();
    this.descartar.mockClear();
    for (const [nome, id] of Object.entries(DEPARTAMENTOS)) banco.inserir(Department, { id, nome, isActive: true });
    banco.inserir(TipoDocumental, { id: TIPO_DOCUMENTAL_ID, nome: 'Contrato' });
    for (const nome of NOMES_DAS_PESSOAS) {
      const { superAdmin, desativada, empresa } = pessoa(nome);
      banco.inserir(User, {
        id: idDaPessoa(nome),
        name: nome,
        email: `${idDaPessoa(nome)}@ged.local`,
        superAdmin: superAdmin === true,
        isActive: !desativada,
        perfilEmpresaId: empresa ? this.perfil('EMPRESA', empresa) : null,
      });
      for (const [departamentoId, permissoes] of permissoesPorDepartamento(nome)) {
        this.darPerfil(nome, departamentoId, permissoes);
      }
    }
    for (const caso of CASOS) {
      const documentId = idDoDocumento(caso);
      this.documento({
        id: documentId,
        nome: caso.documento,
        nivelAcesso: caso.nivel,
        departamentoId: caso.departamento && DEPARTAMENTOS[caso.departamento],
        criadoPor: caso.autor ? idDaPessoa(caso.autor) : null,
      });
      if (caso.adicional) {
        banco.inserir(DocumentAccessDepartment, {
          documentId, departamentoId: DEPARTAMENTOS.adicional, tipo: caso.adicional,
        });
      }
      for (const liberada of caso.liberadas ?? []) {
        banco.inserir(DocumentAccessUser, { documentId, usuarioId: idDaPessoa(liberada) });
      }
    }
  }

  /** O mesmo, com os Dossiês e Arquivos do gabarito: vazios, abertos e no departamento dono. */
  reporAcervo(): void {
    this.repor();
    const { banco } = this;
    for (const { id, nome, nivel } of CASOS_DE_DOSSIE) {
      banco.inserir(Dossie, { ...dossieAberto, id, nome, nivelAcesso: nivel, departamentoId: DEPARTAMENTOS.dono });
    }
    for (const [i, { id, nome, nivel, adicional }] of CASOS_DE_ARQUIVO.entries()) {
      banco.inserir(Arquivo, {
        ...arquivoAberto(i + 1), id, nome, nivelAcesso: nivel, departamentoId: DEPARTAMENTOS.dono,
      });
      if (adicional) {
        banco.inserir(ArquivoDepartment, { arquivoId: id, departamentoId: DEPARTAMENTOS.adicional, tipo: adicional });
      }
    }
  }

  perfil(escopo: Escopo, permissoes: readonly CodigoPermissao[]): string {
    return this.banco.inserir(Perfil, { nome: 'Teste', escopo, permissoes: [...permissoes] }).id;
  }

  /** O perfil da pessoa no departamento passa a ser um com estas permissões. */
  darPerfil(nome: NomeDaPessoa, departamentoId: string, permissoes: readonly CodigoPermissao[]): void {
    const perfilId = this.perfil('DEPARTAMENTO', permissoes);
    const vinculo = this.banco
      .linhas(UserDepartment)
      .find((v) => v.usuarioId === idDaPessoa(nome) && v.departamentoId === departamentoId);
    if (vinculo) vinculo.perfilId = perfilId;
    else this.banco.inserir(UserDepartment, { usuarioId: idDaPessoa(nome), departamentoId, perfilId });
  }

  documento(dados: Partial<Document>): Document {
    const chave = dados.id ?? 'avulso';
    return this.banco.inserir(Document, {
      nome: 'Documento',
      descricao: null,
      nivelAcesso: 'RESTRITO',
      fundamento: null,
      fundamentoTexto: null,
      departamentoId: DEPARTAMENTOS.dono,
      criadoPor: null,
      classeId: null,
      temporalidadeId: null,
      dossieId: null,
      fase: 'CORRENTE',
      dataDocumento: new Date('2026-01-01'),
      faseDesde: new Date('2026-01-01'),
      excluidoEm: null,
      exclusaoSolicitadaEm: null,
      exclusaoSolicitadaPor: null,
      validade: null,
      isActive: true,
      destaque: false,
      exigeCadastro: false,
      arquivoNome: 'conteudo.pdf',
      arquivoChave: `segredo/${chave}.pdf`,
      arquivoMimeType: 'application/pdf',
      arquivoTamanho: 8,
      ...dados,
    });
  }

  gravado(id: string): Document {
    const documento = this.banco.linhas(Document).find((d) => d.id === id);
    if (!documento) throw new Error(`Documento não encontrado: ${id}`);
    return documento;
  }

  /** Um registro na Auditoria, com o que a coluna vale quando nada se informa. */
  registro(dados: Partial<AuditLog>): AuditLog {
    return this.banco.inserir(AuditLog, {
      usuarioId: null, entidade: null, entidadeId: null, ipCliente: null, userAgent: null,
      dadosAnteriores: null, dadosNovos: null, nivelAcesso: null, ...dados,
    });
  }

  // O último gravado vem primeiro. A consulta de verdade se prova em `test/db/auditoria.db-spec.ts`.
  private registros({ usuarioId, acao, entidade, page = 1, limit = 20 }: AuditLogFilter) {
    const achados = this.banco
      .linhas(AuditLog)
      .filter(
        (log) =>
          (!usuarioId || log.usuarioId === usuarioId) &&
          (!acao || log.acao.toLowerCase().includes(acao.toLowerCase())) &&
          (!entidade || log.entidade === entidade),
      )
      .reverse();
    return { data: achados.slice((page - 1) * limit, page * limit), total: achados.length };
  }

  /** Quem está liberado para o Documento: pessoas e departamentos adicionais, com o tipo de cada um. */
  liberacoes(documentId: string): {
    readonly pessoas: string[];
    readonly departamentos: Readonly<Record<string, TipoDeAcesso>>;
  } {
    const { banco } = this;
    return {
      pessoas: banco.linhas(DocumentAccessUser).flatMap((l) => (l.documentId === documentId ? [l.usuarioId] : [])),
      departamentos: Object.fromEntries(
        banco
          .linhas(DocumentAccessDepartment)
          .flatMap((l) => (l.documentId === documentId ? [[l.departamentoId, l.tipo]] : [])),
      ),
    };
  }

  /** Em `/documents`, ou no caminho inteiro se começar com barra. Com o Departamento ativo que a tela da pessoa informa, ou outro. */
  pedir(
    metodo: 'get' | 'post' | 'patch' | 'delete',
    caminho: string,
    quem: NomeDaPessoa,
    { ativo = idDoAtivo(quem), noToken = {} }: { readonly ativo?: string | null; readonly noToken?: object } = {},
  ): request.Test {
    if (!this.app) throw new Error('App não iniciada');
    const sub = idDaPessoa(quem);
    const token = this.app.get(JwtService).sign({ sub, email: 'x@ged.local', sid: this.banco.sessaoDe(sub), ...noToken });
    const pedido = this.semSessao(metodo, caminho).set('Authorization', `Bearer ${token}`);
    return ativo ? pedido.set(CABECALHO_DEPARTAMENTO_ATIVO, ativo) : pedido;
  }

  semSessao(metodo: 'get' | 'post' | 'patch' | 'delete', caminho: string): request.Test {
    if (!this.app) throw new Error('App não iniciada');
    const pedido = request(this.endereco)
      [metodo](caminho.startsWith('/') ? caminho : `/documents${caminho && `/${caminho}`}`)
      .agent(this.conexoes);
    // O corpo chega como a web o lê: o que deu certo sai do envelope, como em `apiClient`.
    pedido.on('response', (resposta: request.Response) => {
      if (resposta.body?.success === true) resposta.body = resposta.body.data;
    });
    return pedido;
  }
}

/** O id do Documento do gabarito com este nome. */
export function idDoCaso(nome: string): string {
  const caso = CASOS.find(({ documento }) => documento === nome);
  if (!caso) throw new Error(`Caso não encontrado: ${nome}`);
  return idDoDocumento(caso);
}
