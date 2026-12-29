import { anoNoFusoDaInstancia, hojeNoFusoDaInstancia } from '@ged/utils';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { setTimeout as esperar } from 'node:timers/promises';
import { Test, type TestingModule } from '@nestjs/testing';
import { ForbiddenException, type INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import {
  Department,
  type Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Dossie,
  NIVEL_ACESSO,
} from '@ged/database';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard, USER_PERMISSIONS_SERVICE } from '@/common/guards/permissions.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { ClassesService, CLASSE_REPOSITORY } from '@/modules/classes/classes.service';
import { TEMPORALIDADE_REPOSITORY } from '@/modules/classes/temporalidades.service';
import { DocumentsController } from '@/modules/documents/documents.controller';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DOCUMENT_REPOSITORY } from '@/modules/documents/interfaces/document-repository.interface';
import type { IDocumentRepository } from '@/modules/documents/interfaces/document-repository.interface';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import {
  PROTOCOLO_REPOSITORY,
  type IProtocoloRepository,
} from '@/modules/documents/protocolo/protocolo.repository';
import { STORAGE_SERVICE } from '@/modules/storage/interfaces/storage.interface';
import {
  TiposDocumentaisService,
  TIPO_DOCUMENTAL_REPOSITORY,
} from '@/modules/tipos-documentais/tipos-documentais.service';
import { InMemoryClasseRepository, InMemoryTemporalidadeRepository } from '../fakes/classes.fakes';
import { InMemoryTipoDocumentalRepository } from '../fakes/tipos-documentais.fakes';
import {
  DOC,
  DOCX,
  EXECUTAVEL,
  JPEG,
  OFFICE_COM_SENHA,
  PNG,
  RTF,
  TIPO,
  XLS,
  XLSX,
  ole,
  pdf,
  zip,
} from '../fixtures/conteudos';
import { contaDoTokenEm } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DEPT = '11111111-1111-4111-8111-111111111111';
const OUTRO_DEPT = '11111111-1111-4111-8111-222222222222';
const CONTEUDO = pdf('conteúdo do contrato');
const SHA256_CONTEUDO = createHash('sha256').update(CONTEUDO).digest('hex');
// CPF/CNPJ com dígitos verificadores válidos (gerados para teste).
const CPF_VALIDO = '529.982.247-25';
const CNPJ_VALIDO = '11.222.333/0001-81';

// Fakes em memória: o teste observa o comportamento pela API HTTP, não pelas chamadas.
class Banco {
  readonly classes = new InMemoryClasseRepository();
  readonly temporalidades = new InMemoryTemporalidadeRepository();
  readonly tiposDocumentais = new InMemoryTipoDocumentalRepository();
  readonly documents = new Map<string, Record<string, unknown>>();
  // Uma sequência por ano, como a tabela protocolo_sequencias.
  readonly sequencias = new Map<number, number>();
  private seq = 0;

  novoId(): string {
    this.seq += 1;
    return `33333333-3333-4333-8333-${String(this.seq).padStart(12, '0')}`;
  }

  async carregarDocumento(id: string): Promise<Document | null> {
    const row = this.documents.get(id);
    if (!row) return null;
    const temporalidade =
      this.temporalidades.rows.find((t) => t.id === row['temporalidadeId']) ?? null;
    const classe =
      typeof row['classeId'] === 'string' ? await this.classes.findById(row['classeId']) : null;
    const tipoDocumental =
      typeof row['tipoDocumentalId'] === 'string'
        ? await this.tiposDocumentais.findById(row['tipoDocumentalId'])
        : null;
    return { ...row, classe, temporalidade, tipoDocumental } as unknown as Document;
  }
}

class InMemoryProtocoloRepository implements IProtocoloRepository {
  constructor(private readonly banco: Banco) {}

  async proximaSequencia(ano: number): Promise<number> {
    const proxima = (this.banco.sequencias.get(ano) ?? 0) + 1;
    this.banco.sequencias.set(ano, proxima);
    return proxima;
  }
}

// EntityManager mínimo para a transação do Protocolar.
function fakeDataSource(banco: Banco): { transaction: jest.Mock } {
  const manager = {
    create: (_entity: unknown, data: Record<string, unknown>) => ({ ...data }),
    save: async (_entity: unknown, data: Record<string, unknown>) => {
      const agora = new Date();
      // Defaults que o banco preencheria.
      const row = {
        ...data,
        id: typeof data['id'] === 'string' ? data['id'] : banco.novoId(),
        excluidoEm: null,
        isActive: true,
        createdAt: agora,
        updatedAt: agora,
      };
      banco.documents.set(row.id, row);
      return row;
    },
    update: async (_entity: unknown, id: string, data: Record<string, unknown>) => {
      const current = banco.documents.get(id);
      if (current) banco.documents.set(id, { ...current, ...data });
    },
    findOne: async (_entity: unknown, { where }: { where: { id: string } }) =>
      banco.carregarDocumento(where.id),
    findOneOrFail: async (_entity: unknown, { where }: { where: { id: string } }) =>
      banco.carregarDocumento(where.id),
  };
  return { transaction: jest.fn((cb: (m: typeof manager) => unknown) => cb(manager)) };
}

describe('Protocolar (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let banco: Banco;
  let oficioId: string;
  let auditoria: { log: jest.Mock };
  let departamentosDoUsuario: jest.Mock;
  let guardados: Buffer[];
  let apagarDoStorage: jest.Mock;
  let antesDeGuardar: () => Promise<void>;
  let applyConfidentiality: { execute: jest.Mock };

  function token(sub = 'user-uuid-1', role = 'ADMIN'): string {
    return `Bearer ${jwtService.sign({ sub, email: 'u@ged.local', role })}`;
  }

  function protocolar(
    campos: Record<string, string> = {},
    nomeDoConteudo = 'contrato.pdf',
    conteudo = CONTEUDO,
    contentType: string = TIPO.PDF,
  ): request.Test {
    const req = request(app.getHttpServer())
      .post('/documents')
      .set('Authorization', token())
      .attach('arquivo', conteudo, { filename: nomeDoConteudo, contentType });
    const todos: Record<string, string> = {
      origem: 'NATO_DIGITAL',
      tipoDocumentalId: oficioId,
      ...campos,
    };
    for (const [nome, valor] of Object.entries(todos)) req.field(nome, valor);
    return req;
  }

  beforeEach(async () => {
    banco = new Banco();
    oficioId = (await banco.tiposDocumentais.create({ nome: 'Ofício' })).id;
    auditoria = { log: jest.fn().mockResolvedValue(undefined) };
    departamentosDoUsuario = jest.fn().mockResolvedValue([]);
    guardados = [];
    antesDeGuardar = () => Promise.resolve();
    apagarDoStorage = jest.fn().mockResolvedValue(undefined);
    applyConfidentiality = {
      execute: jest.fn(async ({ requestedNivelAcesso }: { requestedNivelAcesso?: string }) => ({
        nivelAcesso: requestedNivelAcesso ?? NIVEL_ACESSO.RESTRITO,
      })),
    };
    const storage = {
      save: jest.fn(async ({ buffer }: { buffer: Buffer }) => {
        guardados.push(buffer);
        await antesDeGuardar();
        return { chave: `chave-${banco.documents.size + 1}`, tamanho: buffer.length };
      }),
      getStream: jest.fn(async () => Readable.from([CONTEUDO])),
      delete: apagarDoStorage,
    };
    const documentRepository: IDocumentRepository = {
      count: jest.fn(),
      findAll: jest.fn(),
      findById: (id: string) => banco.carregarDocumento(id),
      create: jest.fn(),
      update: jest.fn(),
      restaurarDaLixeira: jest.fn(),
      findExpiradosNaLixeira: jest.fn(),
      apagarSeExpirado: jest.fn(),
      findNomes: async () => ({ departamentoNome: null, protocoladoPor: null }),
      atualizarSePedidoPendente: jest.fn(),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [DocumentsController],
      providers: [
        ClassesService,
        TiposDocumentaisService,
        { provide: TIPO_DOCUMENTAL_REPOSITORY, useValue: banco.tiposDocumentais },
        DocumentsService,
        UploadDocumentUseCase,
        { provide: CLASSE_REPOSITORY, useValue: banco.classes },
        { provide: TEMPORALIDADE_REPOSITORY, useValue: banco.temporalidades },
        { provide: DOCUMENT_REPOSITORY, useValue: documentRepository },
        { provide: PROTOCOLO_REPOSITORY, useValue: new InMemoryProtocoloRepository(banco) },
        {
          provide: getRepositoryToken(Department),
          useValue: { findOne: jest.fn().mockResolvedValue({ id: DEPT }) },
        },
        { provide: getRepositoryToken(Dossie), useValue: { findOne: jest.fn() } },
        {
          provide: getRepositoryToken(DocumentAccessDepartment),
          useValue: { find: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: getRepositoryToken(DocumentAccessUser),
          useValue: { find: jest.fn().mockResolvedValue([]) },
        },
        { provide: getDataSourceToken(), useValue: fakeDataSource(banco) },
        { provide: STORAGE_SERVICE, useValue: storage },
        { provide: ApplyDocumentConfidentialityUseCase, useValue: applyConfidentiality },
        { provide: AuditLogsService, useValue: auditoria },
        { provide: USER_PERMISSIONS_SERVICE, useValue: { hasPermission: jest.fn().mockResolvedValue(true) } },
        { provide: UserDepartmentsService, useValue: { findByUserId: departamentosDoUsuario } },
        { provide: ModoUsoService, useValue: { permite: jest.fn().mockResolvedValue(true) } },
        JwtStrategy,
        contaDoTokenEm(() => [OUTRO_DEPT]),
        Reflector,
        RolesGuard,
        PermissionsGuard,
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) => new JwtAuthGuard(reflector),
          inject: [Reflector],
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterEach(async () => {
    await app.close();
  });

  it('should give the Documento a Número de protocolo and the SHA-256 of the Conteúdo', async () => {
    const ano = anoNoFusoDaInstancia();

    const { body } = await protocolar().expect(201);

    expect(body.data).toEqual(
      expect.objectContaining({
        numeroProtocolo: `${ano}/000001`,
        hashSha256: SHA256_CONTEUDO,
      }),
    );
  });

  it('should number protocolos sequentially without collision when protocoled at the same time', async () => {
    const ano = anoNoFusoDaInstancia();

    const respostas = await Promise.all([protocolar(), protocolar(), protocolar()]);

    const numeros = respostas.map((r) => r.body.data.numeroProtocolo).sort();
    expect(numeros).toEqual([`${ano}/000001`, `${ano}/000002`, `${ano}/000003`]);
  });

  describe('nome do Conteúdo', () => {
    it.each([
      ['acentos', 'Relatório de Gestão.pdf', 'Relatório de Gestão'],
      ['travessão', 'Ata — março.pdf', 'Ata — março'],
      ['aspas curvas', 'Contrato “Água Boa”.pdf', 'Contrato “Água Boa”'],
      ['emoji', 'Aprovação ✅📄.pdf', 'Aprovação ✅📄'],
      ['só ASCII', 'contrato.pdf', 'contrato'],
    ])('should store, show and download the name as written: %s', async (_caso, arquivoNome, nome) => {
      const { body: criado } = await protocolar({}, arquivoNome).expect(201);
      const id: string = criado.data.id;

      // Sem nome informado, o Documento herda o do Conteúdo.
      expect(criado.data).toMatchObject({ arquivoNome, nome });
      const { body: detalhe } = await request(app.getHttpServer())
        .get(`/documents/${id}`)
        .set('Authorization', token())
        .expect(200);
      expect(detalhe.data).toMatchObject({ arquivoNome, nome });
      const download = await request(app.getHttpServer())
        .get(`/documents/${id}/download`)
        .set('Authorization', token())
        .expect(200);
      const [, nomeBaixado = ''] =
        /filename\*=UTF-8''(.+)$/.exec(download.headers['content-disposition']) ?? [];
      expect(decodeURIComponent(nomeBaixado)).toBe(arquivoNome);
    });

    it('should keep the nome informed along with the name of the Conteúdo', async () => {
      const { body } = await protocolar({ nome: 'Prestação de contas' }, 'Balanço.pdf').expect(201);

      expect(body.data).toMatchObject({ nome: 'Prestação de contas', arquivoNome: 'Balanço.pdf' });
    });
  });

  describe('tipo do Conteúdo', () => {
    const enviar = (conteudo: Buffer, tipo: string, campos: Record<string, string> = {}) =>
      protocolar(campos, 'contrato', conteudo, tipo);

    it.each([
      ['PDF', CONTEUDO, TIPO.PDF],
      ['PDF com 1024 bytes antes do cabeçalho', Buffer.concat([Buffer.alloc(1024, ' '), CONTEUDO]), TIPO.PDF],
      ['Word antigo', DOC, TIPO.DOC],
      ['Excel antigo', XLS, TIPO.XLS],
      ['Excel 95', ole(['Book']), TIPO.XLS],
      ['RTF salvo como .doc', RTF, TIPO.DOC],
      ['tabela HTML salva como .xls', Buffer.from('<html><table><tr><td>ação</td></tr></table></html>'), TIPO.XLS],
      ['CSV em latin1 salvo como .xls', Buffer.from('mês;situação\r\n1;paga\r\n', 'latin1'), TIPO.XLS],
      ['texto Unicode do Excel salvo como .xls', Buffer.from('\ufeffmês\tvalor\r\n1\t2\r\n', 'utf16le'), TIPO.XLS],
      ['Word novo', DOCX, TIPO.DOCX],
      ['Excel novo', XLSX, TIPO.XLSX],
      ['Word novo com senha', OFFICE_COM_SENHA, TIPO.DOCX],
      ['Excel novo com senha', OFFICE_COM_SENHA, TIPO.XLSX],
      ['Word com a lista de tipos no fim do ZIP', zip(['word/document2.xml', '[Content_Types].xml']), TIPO.DOCX],
      ['Excel com comentário no ZIP', zip(['[Content_Types].xml', 'xl/workbook.xml'], 'exportado'), TIPO.XLSX],
      ['JPEG', JPEG, TIPO.JPEG],
      ['PNG', PNG, TIPO.PNG],
      ['texto em UTF-8', Buffer.from('Relatório de gestão — ação'), TIPO.TEXTO],
      ['texto em UTF-8 com BOM', Buffer.from('\ufeffação'), TIPO.TEXTO],
      ['texto em latin1', Buffer.from('ação', 'latin1'), TIPO.TEXTO],
      ['texto em UTF-16 com BOM', Buffer.from('\ufeffação', 'utf16le'), TIPO.TEXTO],
      ['texto em UTF-16 big-endian com BOM', Buffer.from('\ufeffação', 'utf16le').swap16(), TIPO.TEXTO],
      ['texto vazio', Buffer.alloc(0), TIPO.TEXTO],
    ])('should accept %s and store it as sent', async (_caso, conteudo, tipo) => {
      const { body } = await enviar(conteudo, tipo).expect(201);

      expect(body.data.arquivoMimeType).toBe(tipo);
      expect(guardados).toEqual([conteudo]);
    });

    it.each([
      ['executável como PDF', EXECUTAVEL, TIPO.PDF, 'PDF'],
      ['executável com um cabeçalho de PDF dentro', Buffer.concat([EXECUTAVEL, CONTEUDO]), TIPO.PDF, 'PDF'],
      ['PDF com mais de 1024 bytes antes do cabeçalho', Buffer.concat([Buffer.alloc(1025, ' '), CONTEUDO]), TIPO.PDF, 'PDF'],
      ['PDF vazio', Buffer.alloc(0), TIPO.PDF, 'PDF'],
      ['executável como Word antigo', EXECUTAVEL, TIPO.DOC, 'Word (.doc)'],
      ['contêiner OLE que não é do Office como Word antigo', ole(['Instalador']), TIPO.DOC, 'Word (.doc)'],
      ['Excel antigo como Word antigo', XLS, TIPO.DOC, 'Word (.doc)'],
      ['Word antigo como Excel antigo', DOC, TIPO.XLS, 'Excel (.xls)'],
      ['RTF cortado antes da assinatura como Word antigo', Buffer.from('{\\rt'), TIPO.DOC, 'Word (.doc)'],
      ['HTML como Word antigo', Buffer.from('<html><table></table></html>'), TIPO.DOC, 'Word (.doc)'],
      ['executável como Excel antigo', EXECUTAVEL, TIPO.XLS, 'Excel (.xls)'],
      ['PDF como Excel antigo', CONTEUDO, TIPO.XLS, 'Excel (.xls)'],
      ['RTF como Excel antigo', RTF, TIPO.XLS, 'Excel (.xls)'],
      ['Excel antigo vazio', Buffer.alloc(0), TIPO.XLS, 'Excel (.xls)'],
      ['ZIP comum como Word novo', zip(['leia-me.txt', 'word/nota.txt']), TIPO.DOCX, 'Word (.docx)'],
      ['ZIP comum como Excel novo', zip(['programa.exe']), TIPO.XLSX, 'Excel (.xlsx)'],
      ['ZIP com um Word dentro como Word novo', zip(['contrato.docx']), TIPO.DOCX, 'Word (.docx)'],
      ['ZIP cortado como Word novo', DOCX.subarray(0, 100), TIPO.DOCX, 'Word (.docx)'],
      ['Word novo como Excel novo', DOCX, TIPO.XLSX, 'Excel (.xlsx)'],
      ['Excel novo como Word novo', XLSX, TIPO.DOCX, 'Word (.docx)'],
      ['Word antigo como Word novo', DOC, TIPO.DOCX, 'Word (.docx)'],
      ['PNG como JPEG', PNG, TIPO.JPEG, 'JPEG'],
      ['JPEG como PNG', JPEG, TIPO.PNG, 'PNG'],
      ['executável como texto', EXECUTAVEL, TIPO.TEXTO, 'texto'],
      ['texto com bytes nulos', Buffer.from('linha\0linha'), TIPO.TEXTO, 'texto'],
      ['UTF-16 com caractere nulo', Buffer.from('\ufeffa\0b', 'utf16le'), TIPO.TEXTO, 'texto'],
    ])('should refuse %s before the Storage and the numeração', async (_caso, conteudo, tipo, nome) => {
      const { body } = await enviar(conteudo, tipo).expect(400);

      expect(body.error.message).toContain(`O conteúdo do documento não é do tipo informado: ${nome}.`);
      expect(guardados).toEqual([]);
      expect(banco.documents.size).toBe(0);
      const { body: seguinte } = await protocolar().expect(201);
      expect(seguinte.data.numeroProtocolo).toBe(`${anoNoFusoDaInstancia()}/000001`);
    });

    it('should answer a repeated envio with the Documento registered before the conferência', async () => {
      const envioId = '44444444-4444-4444-8444-444444444444';
      const { body: primeira } = await protocolar({ envioId }).expect(201);
      // Registrado quando o tipo ainda não era conferido.
      const registrado = banco.documents.get(primeira.data.id);
      banco.documents.set(primeira.data.id, {
        ...registrado,
        hashSha256: createHash('sha256').update(EXECUTAVEL).digest('hex'),
      });

      const { body } = await enviar(EXECUTAVEL, TIPO.PDF, { envioId }).expect(201);

      expect(body.data).toMatchObject({
        id: primeira.data.id,
        numeroProtocolo: primeira.data.numeroProtocolo,
        jaRegistrado: true,
      });
    });
  });

  describe('envio repetido (a resposta se perdeu e a pessoa tentou de novo)', () => {
    const ENVIO = '44444444-4444-4444-8444-444444444444';

    it('should register the Documento once and answer with the one already registered', async () => {
      const ano = anoNoFusoDaInstancia();
      const primeira = await protocolar({ envioId: ENVIO, nome: 'Contrato' }).expect(201);

      const segunda = await protocolar({ envioId: ENVIO, nome: 'Contrato corrigido' }).expect(201);

      expect(primeira.body.data).toMatchObject({ numeroProtocolo: `${ano}/000001`, jaRegistrado: false });
      expect(segunda.body.data).toMatchObject({
        id: primeira.body.data.id,
        numeroProtocolo: `${ano}/000001`,
        nome: 'Contrato',
        jaRegistrado: true,
      });
      expect(banco.documents.size).toBe(1);
      expect(auditoria.log).toHaveBeenCalledTimes(1);
    });

    it('should treat the same envio from another person as theirs, without a sign of the first', async () => {
      const primeira = await protocolar({ envioId: ENVIO, nome: 'Da primeira pessoa' }).expect(201);
      const [gravado] = [...banco.documents.values()];

      const segunda = await protocolar({ envioId: ENVIO })
        .set('Authorization', token('user-uuid-2'))
        .expect(201);

      expect(segunda.body.data.jaRegistrado).toBe(false);
      expect(segunda.body.data.id).not.toBe(primeira.body.data.id);
      expect(JSON.stringify(segunda.body)).not.toContain('Da primeira pessoa');
      expect(banco.documents.get(primeira.body.data.id)).toEqual(gravado);
    });

    it.each([
      ['of another person', { criadoPor: 'user-uuid-2' }],
      ['Sigiloso', { nivelAcesso: NIVEL_ACESSO.SIGILOSO, criadoPor: 'user-uuid-2' }],
      ['in the Lixeira', { excluidoEm: new Date() }],
    ])('should answer the id of a Documento %s like an id nobody uses', async (_caso, mudanca) => {
      const { body } = await protocolar({ nome: 'Alvo' }).expect(201);
      const id: string = body.data.id;
      const alvo = { ...banco.documents.get(id), ...mudanca };
      banco.documents.set(id, alvo);

      const usado = await protocolar({ envioId: id, nome: 'Tentativa' }).expect(201);
      const livre = await protocolar({ envioId: ENVIO, nome: 'Tentativa' }).expect(201);

      for (const resposta of [usado, livre]) {
        expect(resposta.body.data).toMatchObject({ nome: 'Tentativa', jaRegistrado: false });
      }
      expect(usado.body.data.id).not.toBe(id);
      expect(banco.documents.get(id)).toEqual(alvo);
    });

    it('should refuse the same envio with another Conteúdo, and keep what was registered', async () => {
      const { body } = await protocolar({ envioId: ENVIO }).expect(201);
      const alvo = { ...banco.documents.get(body.data.id), hashSha256: 'outro' };
      banco.documents.set(body.data.id, alvo);

      await protocolar({ envioId: ENVIO }).expect(409);
      expect([...banco.documents.values()]).toEqual([alvo]);
    });

    it('should say so when it was registered and then sent to the Lixeira', async () => {
      const { body: primeira } = await protocolar({ envioId: ENVIO }).expect(201);
      const { id } = primeira.data;
      banco.documents.set(id, { ...banco.documents.get(id), excluidoEm: new Date() });

      const { body } = await protocolar({ envioId: ENVIO }).expect(409);
      expect(JSON.stringify(body)).toContain('Lixeira');
    });

    it.each([
      ['in use', null],
      ['in the Lixeira', new Date()],
    ])('should not return data of a Documento %s the person can no longer read', async (_caso, excluidoEm) => {
      const { body: primeira } = await protocolar({ envioId: ENVIO }).expect(201);
      const { id, numeroProtocolo } = primeira.data;
      banco.documents.set(id, { ...banco.documents.get(id), departamentoId: DEPT, excluidoEm });

      const { body } = await protocolar({ envioId: ENVIO, departamentoId: OUTRO_DEPT })
        .set('Authorization', token('user-uuid-1', 'VIEWER'))
        .expect(404);
      expect(JSON.stringify(body)).not.toContain(numeroProtocolo);
    });

    it('should refuse an envio that is not a UUID', async () => {
      await protocolar({ envioId: 'abc' }).expect(400);
      expect(banco.documents.size).toBe(0);
    });
  });

  describe('Protocolo que falha depois de guardar o Conteúdo', () => {
    const ENVIO = '44444444-4444-4444-8444-444444444444';
    const RECUSA = 'Você não tem permissão para gerenciar o nível de acesso deste documento';
    let logDeErro: jest.SpyInstance;

    beforeEach(() => {
      logDeErro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => logDeErro.mockRestore());

    it('should answer with the original error and remove the Conteúdo', async () => {
      applyConfidentiality.execute.mockRejectedValue(new ForbiddenException(RECUSA));

      const { body } = await protocolar().expect(403);

      expect(body.error.message).toBe(RECUSA);
      expect(apagarDoStorage).toHaveBeenCalledWith('chave-1');
      expect(logDeErro).not.toHaveBeenCalled();
    });

    it('should answer with the original error and log the Chave when the Conteúdo cannot be removed', async () => {
      applyConfidentiality.execute.mockRejectedValue(new ForbiddenException(RECUSA));
      apagarDoStorage.mockRejectedValue(new Error('conexão recusada'));

      const { body } = await protocolar().expect(403);

      expect(body.error.message).toBe(RECUSA);
      expect(logDeErro).toHaveBeenCalledWith(
        expect.stringMatching(/órfão.*chave-1.*conexão recusada/),
        expect.stringContaining('conexão recusada'),
      );
    });

    // Dois envios iguais e simultâneos: o segundo só descobre o primeiro dentro da transação.
    it('should answer a simultaneous envio with the Documento registered when its copy cannot be removed', async () => {
      apagarDoStorage.mockRejectedValue(new Error('conexão recusada'));
      // Os dois guardam o Conteúdo antes de qualquer registro, e um registra antes do outro.
      antesDeGuardar = async () => {
        const vez = guardados.length;
        while (guardados.length < 2 || banco.documents.size < vez - 1) await esperar(1);
      };

      const respostas = await Promise.all([
        protocolar({ envioId: ENVIO }).expect(201),
        protocolar({ envioId: ENVIO }).expect(201),
      ]);

      const dados = respostas.map((r) => r.body.data);
      expect(guardados).toHaveLength(2);
      expect(dados.map((d) => d.jaRegistrado).sort()).toEqual([false, true]);
      expect(dados[0].id).toBe(dados[1].id);
      expect(banco.documents.size).toBe(1);
      expect(logDeErro).toHaveBeenCalledWith(expect.stringMatching(/órfão.*chave-/), expect.anything());
    });
  });

  it('should restart the sequência in a new ano', async () => {
    banco.sequencias.set(2026, 41);
    // Meia-noite em São Paulo (UTC-3).
    jest.useFakeTimers({ now: new Date('2027-01-01T03:00:01Z'), doNotFake: notDate() });
    try {
      const { body } = await protocolar().expect(201);
      expect(body.data.numeroProtocolo).toBe('2027/000001');
    } finally {
      jest.useRealTimers();
    }
  });

  it('should keep the ano of São Paulo on New Year eve night', async () => {
    banco.sequencias.set(2026, 41);
    // 31/12/2026 22:00 em São Paulo: o UTC já está em 2027.
    jest.useFakeTimers({ now: new Date('2027-01-01T01:00:00Z'), doNotFake: notDate() });
    try {
      const { body } = await protocolar().expect(201);
      expect(body.data.numeroProtocolo).toBe('2026/000042');
    } finally {
      jest.useRealTimers();
    }
  });

  it('should store data do documento, origem and Interessado as informed', async () => {
    const { body } = await protocolar({
      dataDocumento: '2019-05-20',
      origem: 'DIGITALIZADO',
      interessadoNome: 'Maria da Silva',
      interessadoDocumento: CPF_VALIDO,
    }).expect(201);

    expect(body.data).toEqual(
      expect.objectContaining({
        dataDocumento: '2019-05-20',
        origem: 'DIGITALIZADO',
        interessadoNome: 'Maria da Silva',
        interessadoDocumento: '52998224725',
      }),
    );
  });

  it('should accept a CNPJ as documento do Interessado', async () => {
    const { body } = await protocolar({
      interessadoNome: 'Empresa Ltda',
      interessadoDocumento: CNPJ_VALIDO,
    }).expect(201);

    expect(body.data.interessadoDocumento).toBe('11222333000181');
  });

  it('should default data do documento to the day of the Protocolo and leave the Interessado empty', async () => {
    const hoje = hojeNoFusoDaInstancia();

    const { body } = await protocolar().expect(201);

    expect(body.data).toEqual(
      expect.objectContaining({ dataDocumento: hoje, interessadoNome: null, interessadoDocumento: null }),
    );
  });

  it('should count the prazo from the data do documento', async () => {
    const classe = await banco.classes.create({ codigo: '010', nome: 'Contratos' });
    await banco.temporalidades.publish({
      classeId: classe.id,
      prazoCorrente: 2,
      prazoIntermediario: 1,
      unidade: 'ANOS',
      eventoInicio: 'DATA_DOCUMENTO',
      destinacao: 'ELIMINACAO',
      vigenteDesde: '2010-01-01',
      criadoPor: null,
    });

    const { body } = await protocolar({
      departamentoId: DEPT,
      classeId: classe.id,
      dataDocumento: '2015-03-10',
    }).expect(201);

    expect(body.data).toEqual(
      expect.objectContaining({ vencimentoCorrente: '2017-03-10', aptoTransferencia: true }),
    );
  });

  it('should require the origem', async () => {
    await request(app.getHttpServer())
      .post('/documents')
      .set('Authorization', token())
      .attach('arquivo', CONTEUDO, { filename: 'contrato.pdf', contentType: 'application/pdf' })
      .field('tipoDocumentalId', oficioId)
      .expect(400);
  });

  it('should store the Tipo documental chosen from the cadastro', async () => {
    const { body } = await protocolar().expect(201);

    expect(body.data).toEqual(
      expect.objectContaining({
        tipoDocumentalId: oficioId,
        tipoDocumental: { id: oficioId, nome: 'Ofício' },
      }),
    );
  });

  it('should require the Tipo documental', async () => {
    const { body } = await request(app.getHttpServer())
      .post('/documents')
      .set('Authorization', token())
      .attach('arquivo', CONTEUDO, { filename: 'contrato.pdf', contentType: 'application/pdf' })
      .field('origem', 'NATO_DIGITAL')
      .expect(400);

    expect(JSON.stringify(body)).toContain('Tipo documental');
    expect(banco.documents.size).toBe(0);
  });

  it('should refuse an inactive Tipo documental', async () => {
    await banco.tiposDocumentais.update(oficioId, { isActive: false });

    await protocolar().expect(400);
    expect(banco.documents.size).toBe(0);
  });

  it('should refuse an unknown Tipo documental', async () => {
    await protocolar({ tipoDocumentalId: '99999999-9999-4999-8999-999999999999' }).expect(400);
    expect(banco.documents.size).toBe(0);
  });

  it('should answer tipo and origem as null for an old Documento without them ("não informado")', async () => {
    const { body: criado } = await protocolar().expect(201);
    const id: string = criado.data.id;
    const antigo = banco.documents.get(id);
    banco.documents.set(id, { ...antigo, tipoDocumentalId: null, origem: null, excluidoEm: null });

    const { body } = await request(app.getHttpServer())
      .get(`/documents/${id}`)
      .set('Authorization', token())
      .expect(200);

    expect(body.data).toEqual(
      expect.objectContaining({ tipoDocumentalId: null, tipoDocumental: null, origem: null }),
    );
  });

  it.each([
    ['an unknown origem', { origem: 'FOTOCOPIA' }],
    ['an invalid CPF/CNPJ', { interessadoNome: 'Maria', interessadoDocumento: '123.456.789-00' }],
    ['a CPF/CNPJ without the nome do Interessado', { interessadoDocumento: CPF_VALIDO }],
    ['an invalid data do documento', { dataDocumento: '20/05/2019' }],
  ])('should refuse %s', async (_caso, campos) => {
    await protocolar(campos).expect(400);
    expect(banco.documents.size).toBe(0);
  });
});

// Só o Date é falso: timers e microtasks reais para o supertest/HTTP seguirem funcionando.
function notDate(): FakeableAPI[] {
  return [
    'hrtime',
    'nextTick',
    'performance',
    'queueMicrotask',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'requestIdleCallback',
    'cancelIdleCallback',
    'setImmediate',
    'clearImmediate',
    'setInterval',
    'clearInterval',
    'setTimeout',
    'clearTimeout',
  ];
}

type FakeableAPI = NonNullable<Parameters<typeof jest.useFakeTimers>[0]> extends infer C
  ? C extends { doNotFake?: ReadonlyArray<infer A> }
    ? A
    : never
  : never;
