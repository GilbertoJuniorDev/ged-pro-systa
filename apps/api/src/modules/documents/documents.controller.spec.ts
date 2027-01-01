import { Readable } from 'node:stream';
import { Test, type TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException, StreamableFile } from '@nestjs/common';
import { NIVEL_ACESSO, DOCUMENT_FASE } from '@ged/database';
import type { Document } from '@ged/database';
import type { Response } from 'express';
import type { JwtPayload } from '@ged/types';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { ContaAtualService } from '../acesso/conta-atual.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DocumentsController } from './documents.controller';
import { DocumentsService, type LiberacoesDeAcesso } from './documents.service';
import { DocumentResponseDto } from './dto/document-response.dto';
import type { CreateDocumentDto } from './dto/create-document.dto';
import type { UpdateDocumentDto } from './dto/update-document.dto';

const makeDocument = (overrides: Partial<Document> = {}): Document =>
  ({
    id: 'doc-1',
    nome: 'Contrato',
    descricao: null,
    validade: null,
    nivelAcesso: NIVEL_ACESSO.RESTRITO,
    departamentoId: 'dept-1',
    classeId: 'classe-1',
    temporalidadeId: 'temporalidade-1',
    dossieId: null,
    fase: DOCUMENT_FASE.CORRENTE,
    faseDesde: new Date('2026-01-01'),
    numeroProtocolo: '2026/000001',
    hashSha256: null,
    dataDocumento: new Date('2026-01-01'),
    origem: null,
    interessadoNome: null,
    interessadoDocumento: null,
    arquivoNome: 'contrato.pdf',
    arquivoChave: 'drive-file-id',
    arquivoMimeType: 'application/pdf',
    arquivoTamanho: 1024,
    isActive: true,
    destaque: false,
    exigeCadastro: false,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...overrides,
  }) as Document;

const makeResponseDto = (overrides: Partial<DocumentResponseDto> = {}): DocumentResponseDto =>
  new DocumentResponseDto({
    id: 'doc-1',
    nome: 'Contrato',
    descricao: null,
    validade: null,
    nivelAcesso: NIVEL_ACESSO.RESTRITO,
    fundamento: 'DADOS_PESSOAIS',
    fundamentoTexto: null,
    departamentoId: 'dept-1',
    classeId: 'classe-1',
    classe: { id: 'classe-1', codigo: '010.1', nome: 'Contratos' },
    dossieId: null,
    numeroProtocolo: '2026/000001',
    hashSha256: null,
    dataDocumento: new Date('2026-01-01'),
    origem: null,
    tipoDocumentalId: null,
    tipoDocumental: null,
    interessadoNome: null,
    interessadoDocumento: null,
    arquivoNome: 'contrato.pdf',
    arquivoMimeType: 'application/pdf',
    arquivoTamanho: 1024,
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    cicloDeVida: {
      temporalidadeId: 'temporalidade-1',
      temporalidadeVersao: 1,
      destinacao: 'ELIMINACAO',
      fase: overrides.fase ?? DOCUMENT_FASE.CORRENTE,
      faseDesde: new Date('2026-01-01'),
      vencimentoCorrente: new Date('2026-07-01'),
      vencimentoIntermediario: null,
      aptoTransferencia: false,
      aguardandoDestinacao: false,
    },
    destaque: false,
    exigeCadastro: false,
    situacao: null,
    departamentosAdicionais: [],
    acessoUsuarioIds: [],
    exclusaoPendente: null,
    ...overrides,
  });

const makeJwtPayload = (overrides: Partial<JwtPayload> = {}): JwtPayload => ({
  sub: 'admin-uuid',
  email: 'admin@ged.local',
  superAdmin: false,
  ...overrides,
});

const makeHttpRequest = (overrides: Partial<HttpRequest> = {}): HttpRequest => ({
  ip: '127.0.0.1',
  headers: { 'user-agent': 'jest' },
  ...overrides,
});

const SEM_LIBERACOES = { departamentosAdicionais: [], acessoUsuarioIds: [] };
const RH = { departamentoId: 'dept-1', nome: 'RH', tipo: 'LEITURA' } as const;

/** O que o serviço diz que a pessoa pode fazer no Documento devolvido. */
const alcanceCom = (liberacoes: LiberacoesDeAcesso) => () => ({
  ve: true,
  veODossie: true,
  acoes: ['EDITAR_DOCUMENTOS'] as const,
  liberacoes,
  departamentoInativo: false,
});

describe('DocumentsController', () => {
  let controller: DocumentsController;
  let documentsService: jest.Mocked<DocumentsService>;
  let auditLogsService: jest.Mocked<Pick<AuditLogsService, 'log'>>;

  beforeEach(async () => {
    const mockDocumentsService = {
      findAll: jest.fn(),
      alcanceDe: jest.fn().mockResolvedValue(({ departamentoId }: Document) => ({
        ve: true,
        veODossie: departamentoId === 'dept-1',
        acoes: departamentoId === 'dept-1' ? ['BAIXAR'] : [],
        liberacoes: SEM_LIBERACOES,
        departamentoInativo: false,
      })),
      findOne: jest.fn(),
      upload: jest.fn(),
      update: jest.fn(),
      transferir: jest.fn(),
      excluir: jest.fn(),
      solicitarExclusao: jest.fn(),
      aprovarExclusao: jest.fn(),
      recusarExclusao: jest.fn(),
      restaurar: jest.fn(),
      getDownload: jest.fn(),
      toResponseDto: jest.fn(),
      getAccessGrants: jest.fn().mockResolvedValue(SEM_LIBERACOES),
      exibeCicloDeVida: jest.fn().mockResolvedValue(true),
      nomesDoDocumento: jest.fn().mockResolvedValue({ departamentoNome: null, protocoladoPor: null }),
    };

    auditLogsService = { log: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [DocumentsController],
      providers: [
        { provide: DocumentsService, useValue: mockDocumentsService },
        { provide: ContaAtualService, useValue: {} },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    controller = module.get(DocumentsController);
    documentsService = module.get(DocumentsService) as jest.Mocked<DocumentsService>;
  });

  describe('findAll', () => {
    it('returns paginated documents mapped through toResponseDto', async () => {
      const documents = [makeDocument()];
      documentsService.findAll.mockResolvedValue({ data: documents, total: 1, page: 1, limit: 20 });
      documentsService.toResponseDto.mockReturnValue(makeResponseDto());

      const result = await controller.findAll({ departamentoId: 'dept-1' }, makeJwtPayload());

      expect(result).toEqual({ data: [{ ...makeResponseDto(), acoes: ['BAIXAR'], dossie: null, protocoladoPor: null, compartilhadoPor: null }], total: 1, page: 1, limit: 20 });
      expect(documentsService.findAll).toHaveBeenCalledWith({ departamentoId: 'dept-1' }, makeJwtPayload());
      expect(documentsService.toResponseDto).toHaveBeenCalledWith(documents[0], undefined, true);
    });

    it('tells what the user can do with each document, and the Dossiê name only to who can open it', async () => {
      const dossie = { id: 'dossie-1', nome: 'Fornecedores' } as Document['dossie'];
      documentsService.findAll.mockResolvedValue({
        data: [
          makeDocument({ dossieId: 'dossie-1', dossie }),
          makeDocument({ departamentoId: 'dept-2', dossieId: 'dossie-1', dossie }),
        ],
        total: 2,
        page: 1,
        limit: 20,
      });
      documentsService.toResponseDto.mockReturnValue(makeResponseDto({ dossieId: 'dossie-1' }));

      const { data } = await controller.findAll({ departamentoId: 'dept-1' }, makeJwtPayload());

      expect(data.map(({ acoes, dossie: resumo }) => [acoes, resumo])).toEqual([
        [['BAIXAR'], { id: 'dossie-1', nome: 'Fornecedores' }],
        [[], null],
      ]);
    });

    it('tells the name of who protocolou each document, and nothing else about them', async () => {
      const autor = { id: 'user-1', name: 'Ana Souza', email: 'ana@ged.local' } as Document['autor'];
      documentsService.findAll.mockResolvedValue({
        data: [makeDocument({ autor }), makeDocument({ autor: null })],
        total: 2,
        page: 1,
        limit: 20,
      });
      documentsService.toResponseDto.mockReturnValue(makeResponseDto());

      const { data } = await controller.findAll({ departamentoId: 'dept-1' }, makeJwtPayload());

      expect(data.map(({ protocoladoPor }) => protocoladoPor)).toEqual(['Ana Souza', null]);
      expect(JSON.stringify(data)).not.toMatch(/user-1|ana@ged\.local/);
    });

    it('forwards search and semDossie query params to the service untouched', async () => {
      documentsService.findAll.mockResolvedValue({ data: [], total: 0, page: 1, limit: 20 });

      await controller.findAll({ departamentoId: 'dept-1', search: 'contrato', semDossie: true }, makeJwtPayload());

      expect(documentsService.findAll).toHaveBeenCalledWith(
        { departamentoId: 'dept-1', search: 'contrato', semDossie: true },
        makeJwtPayload(),
      );
    });
  });

  describe('findOne', () => {
    it('returns a document by id', async () => {
      const document = makeDocument();
      documentsService.findOne.mockResolvedValue(document);
      documentsService.toResponseDto.mockReturnValue(makeResponseDto());

      const result = await controller.findOne('doc-1', makeJwtPayload());

      expect(result.id).toBe('doc-1');
      expect(documentsService.findOne).toHaveBeenCalledWith('doc-1', makeJwtPayload());
    });

    it('throws NotFoundException when the document does not exist', async () => {
      documentsService.findOne.mockRejectedValue(new NotFoundException());

      await expect(controller.findOne('missing', makeJwtPayload())).rejects.toThrow(
        NotFoundException,
      );
    });

    it.each([
      ['the own departamento', 'dept-1', ['BAIXAR']],
      ['another departamento', 'dept-2', []],
    ])('tells what the user can do with it, and the names of a document of %s', async (_caso, departamentoId, acoes) => {
      documentsService.findOne.mockResolvedValue(makeDocument({ departamentoId }));
      documentsService.toResponseDto.mockReturnValue(makeResponseDto({ departamentoId }));
      documentsService.nomesDoDocumento.mockResolvedValue({ departamentoNome: 'Jurídico', protocoladoPor: 'Ana Souza' });

      const result = await controller.findOne('doc-1', makeJwtPayload());

      expect(result).toMatchObject({ acoes, departamentoNome: 'Jurídico', protocoladoPor: 'Ana Souza' });
    });

    it('loads access grants and passes them to toResponseDto', async () => {
      const document = makeDocument();
      const grants = { departamentosAdicionais: [RH], acessoUsuarioIds: ['user-1'] };
      documentsService.findOne.mockResolvedValue(document);
      documentsService.alcanceDe.mockResolvedValue(alcanceCom(grants));
      documentsService.toResponseDto.mockReturnValue(makeResponseDto(grants));

      const result = await controller.findOne('doc-1', makeJwtPayload());

      expect(documentsService.toResponseDto).toHaveBeenCalledWith(document, grants, true);
      expect(result.departamentosAdicionais).toEqual([RH]);
      expect(result.acessoUsuarioIds).toEqual(['user-1']);
    });
  });

  describe('create', () => {
    const dto: CreateDocumentDto = {
      nome: 'Contrato',
      nivelAcesso: NIVEL_ACESSO.RESTRITO,
      departamentoId: 'dept-1',
      classeId: 'classe-1',
      origem: 'NATO_DIGITAL',
      tipoDocumentalId: 'tipo-1',
    };
    const file = { originalname: 'contrato.pdf' } as Express.Multer.File;

    it('uploads a document and logs the action', async () => {
      const created = makeDocument();
      documentsService.upload.mockResolvedValue({ document: created, jaRegistrado: false });
      documentsService.toResponseDto.mockReturnValue(makeResponseDto());

      const result = await controller.create(makeHttpRequest(), makeJwtPayload(), dto, file);

      expect(result.id).toBe('doc-1');
      expect(documentsService.upload).toHaveBeenCalledWith(
        { ...dto, actingUser: makeJwtPayload() },
        file,
      );
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          usuarioId: 'admin-uuid',
          acao: 'CRIAR_DOCUMENTO',
          entidade: 'Document',
          entidadeId: 'doc-1',
        }),
      );
    });

    it('carries destaque and exigeCadastro through to the response when set on upload', async () => {
      const dtoWithFlags: CreateDocumentDto = { ...dto, destaque: true, exigeCadastro: true };
      const created = makeDocument({ destaque: true, exigeCadastro: true });
      documentsService.upload.mockResolvedValue({ document: created, jaRegistrado: false });
      documentsService.toResponseDto.mockReturnValue(
        makeResponseDto({ destaque: true, exigeCadastro: true }),
      );

      const result = await controller.create(
        makeHttpRequest(),
        makeJwtPayload(),
        dtoWithFlags,
        file,
      );

      expect(documentsService.upload).toHaveBeenCalledWith(
        { ...dtoWithFlags, actingUser: makeJwtPayload() },
        file,
      );
      expect(result.destaque).toBe(true);
      expect(result.exigeCadastro).toBe(true);
    });

    it('uploads without nome/classeId and logs null classification', async () => {
      const created = makeDocument({ classeId: null, temporalidadeId: null });
      documentsService.upload.mockResolvedValue({ document: created, jaRegistrado: false });
      documentsService.toResponseDto.mockReturnValue(
        makeResponseDto({ classeId: null, classe: null, temporalidadeId: null }),
      );
      const semNome: CreateDocumentDto = { departamentoId: 'dept-1', origem: 'NATO_DIGITAL', tipoDocumentalId: 'tipo-1' };

      const result = await controller.create(makeHttpRequest(), makeJwtPayload(), semNome, file);

      expect(result.id).toBe('doc-1');
      expect(documentsService.upload).toHaveBeenCalledWith(
        { ...semNome, actingUser: makeJwtPayload() },
        file,
      );
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          dadosNovos: expect.objectContaining({ departamentoId: 'dept-1', classeId: null }),
        }),
      );
    });

    it('throws BadRequestException when no file is provided', async () => {
      await expect(
        controller.create(
          makeHttpRequest(),
          makeJwtPayload(),
          dto,
          undefined as unknown as Express.Multer.File,
        ),
      ).rejects.toThrow(new BadRequestException('Arquivo é obrigatório'));
      expect(documentsService.upload).not.toHaveBeenCalled();
      expect(auditLogsService.log).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when upload fails validation, without logging', async () => {
      documentsService.upload.mockRejectedValue(new BadRequestException('Departamento não encontrado'));

      await expect(
        controller.create(makeHttpRequest(), makeJwtPayload(), dto, file),
      ).rejects.toThrow(BadRequestException);
      expect(auditLogsService.log).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates a document and logs before/after data', async () => {
      const before = makeDocument();
      const updated = makeDocument({ nome: 'Contrato Renovado' });
      documentsService.findOne.mockResolvedValue(before);
      documentsService.update.mockResolvedValue(updated);
      documentsService.toResponseDto.mockReturnValue(makeResponseDto({ nome: 'Contrato Renovado' }));
      const dto: UpdateDocumentDto = { nome: 'Contrato Renovado' };

      const result = await controller.update(makeHttpRequest(), makeJwtPayload(), 'doc-1', dto);

      expect(result.nome).toBe('Contrato Renovado');
      expect(documentsService.update).toHaveBeenCalledWith('doc-1', dto, makeJwtPayload());
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'ATUALIZAR_DOCUMENTO',
          entidade: 'Document',
          entidadeId: 'doc-1',
          dadosAnteriores: expect.objectContaining({ nome: 'Contrato' }),
          dadosNovos: expect.objectContaining({ nome: 'Contrato Renovado' }),
        }),
      );
    });

    it('logs the access grants before and after, and answers with what the user can do now', async () => {
      const before = makeDocument();
      const updated = makeDocument({ nome: 'Contrato Renovado' });
      const grantsBefore = { departamentosAdicionais: [RH], acessoUsuarioIds: [] };
      const grantsAfter = { departamentosAdicionais: [{ ...RH, tipo: 'EDICAO' as const }], acessoUsuarioIds: [] };
      documentsService.findOne.mockResolvedValue(before);
      documentsService.getAccessGrants
        .mockResolvedValueOnce(grantsBefore)
        .mockResolvedValueOnce(grantsAfter);
      documentsService.alcanceDe.mockResolvedValue(alcanceCom(grantsAfter));
      documentsService.update.mockResolvedValue(updated);
      documentsService.toResponseDto.mockReturnValue(
        makeResponseDto({ nome: 'Contrato Renovado', ...grantsAfter }),
      );
      const dto: UpdateDocumentDto = { nome: 'Contrato Renovado' };

      const result = await controller.update(makeHttpRequest(), makeJwtPayload(), 'doc-1', dto);

      expect(result).toMatchObject({ acoes: ['EDITAR_DOCUMENTOS'] });
      expect(documentsService.toResponseDto).toHaveBeenCalledWith(updated, grantsAfter, true);
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          dadosAnteriores: expect.objectContaining({ departamentosAdicionais: ['RH: Leitura'], acessoUsuarioIds: [] }),
          dadosNovos: expect.objectContaining({ departamentosAdicionais: ['RH: Edição'], acessoUsuarioIds: [] }),
        }),
      );
    });

    it('throws NotFoundException when the document does not exist', async () => {
      documentsService.findOne.mockRejectedValue(new NotFoundException());

      await expect(
        controller.update(makeHttpRequest(), makeJwtPayload(), 'missing', {}),
      ).rejects.toThrow(NotFoundException);
      expect(auditLogsService.log).not.toHaveBeenCalled();
    });

    it('carries destaque and exigeCadastro through to the response when updated', async () => {
      const before = makeDocument();
      const updated = makeDocument({ destaque: true, exigeCadastro: true });
      documentsService.findOne.mockResolvedValue(before);
      documentsService.update.mockResolvedValue(updated);
      documentsService.toResponseDto.mockReturnValue(
        makeResponseDto({ destaque: true, exigeCadastro: true }),
      );
      const dto: UpdateDocumentDto = { destaque: true, exigeCadastro: true };

      const result = await controller.update(makeHttpRequest(), makeJwtPayload(), 'doc-1', dto);

      expect(documentsService.update).toHaveBeenCalledWith('doc-1', dto, makeJwtPayload());
      expect(result.destaque).toBe(true);
      expect(result.exigeCadastro).toBe(true);
    });
  });

  describe('transferir', () => {
    it('transfers the document and logs the action', async () => {
      const transferred = makeDocument({
        fase: DOCUMENT_FASE.INTERMEDIARIA,
        faseDesde: new Date('2026-07-06'),
      });
      documentsService.transferir.mockResolvedValue({
        document: transferred,
        anterior: { fase: DOCUMENT_FASE.CORRENTE, faseDesde: '2026-01-01' },
      });
      documentsService.toResponseDto.mockReturnValue(
        makeResponseDto({ fase: DOCUMENT_FASE.INTERMEDIARIA }),
      );

      const result = await controller.transferir(makeHttpRequest(), makeJwtPayload(), 'doc-1', { justificativa: 'Mudança de prédio' });

      expect(documentsService.transferir).toHaveBeenCalledWith('doc-1', makeJwtPayload(), 'Mudança de prédio');
      expect(result.fase).toBe(DOCUMENT_FASE.INTERMEDIARIA);
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'TRANSFERIR_DOCUMENTO',
          entidade: 'Document',
          entidadeId: 'doc-1',
          dadosAnteriores: { fase: 'CORRENTE', faseDesde: '2026-01-01' },
          dadosNovos: { fase: 'INTERMEDIARIA', faseDesde: '2026-07-06', justificativa: 'Mudança de prédio' },
        }),
      );
    });

    it('throws ConflictException when the document is not in fase CORRENTE', async () => {
      documentsService.transferir.mockRejectedValue(
        new ConflictException('Documento não está na fase corrente'),
      );

      await expect(
        controller.transferir(makeHttpRequest(), makeJwtPayload(), 'doc-1', {}),
      ).rejects.toThrow(ConflictException);
      expect(auditLogsService.log).not.toHaveBeenCalled();
    });
  });

  // O registro leva o id gravado no banco, seja como for que ele venha no endereço.
  describe('id do Documento na Auditoria', () => {
    const PEDIDO_ID = 'DOC-1';
    const motivo = { motivo: 'Duplicado' };

    beforeEach(() => {
      const document = makeDocument();
      const decisao = { document, anterior: document };
      documentsService.excluir.mockResolvedValue(document);
      documentsService.solicitarExclusao.mockResolvedValue(document);
      documentsService.aprovarExclusao.mockResolvedValue(decisao);
      documentsService.recusarExclusao.mockResolvedValue(decisao);
      documentsService.restaurar.mockResolvedValue({ tipo: 'RESTAURADO', ...decisao });
    });

    it.each<[string, (req: HttpRequest, user: JwtPayload) => Promise<unknown>]>([
      ['excluir', (req, user) => controller.remove(req, user, PEDIDO_ID, motivo)],
      ['pedir a exclusão', (req, user) => controller.solicitarExclusao(req, user, PEDIDO_ID, motivo)],
      ['aprovar', (req, user) => controller.aprovarExclusao(req, user, PEDIDO_ID)],
      ['recusar', (req, user) => controller.recusarExclusao(req, user, PEDIDO_ID, motivo)],
      ['restaurar', (req, user) => controller.restaurar(req, user, PEDIDO_ID)],
    ])('should be the one in the database when asked to %s', async (_ato, pedir) => {
      await pedir(makeHttpRequest(), makeJwtPayload());

      expect(auditLogsService.log).toHaveBeenCalledWith(expect.objectContaining({ entidadeId: 'doc-1' }));
    });

    it('should also be the one that reads the access grants before and after an update', async () => {
      const document = makeDocument();
      documentsService.findOne.mockResolvedValue(document);
      documentsService.update.mockResolvedValue(document);
      documentsService.getAccessGrants.mockResolvedValue(SEM_LIBERACOES);

      await controller.update(makeHttpRequest(), makeJwtPayload(), PEDIDO_ID, {});

      expect(documentsService.getAccessGrants.mock.calls).toEqual([['doc-1'], ['doc-1']]);
    });
  });

  describe('download', () => {
    it('sets response headers and returns a StreamableFile', async () => {
      const document = makeDocument({ arquivoTamanho: 8 });
      const stream = Readable.from([Buffer.from('contrato')]);
      documentsService.getDownload.mockResolvedValue({ document, stream });
      const res = { set: jest.fn(), once: jest.fn() } as unknown as Response;

      const result = await controller.download('doc-1', makeJwtPayload(), res, jest.fn());

      expect(res.set).toHaveBeenCalledWith({
        'Content-Type': 'application/pdf',
        'Content-Length': '8',
        'Content-Disposition': `attachment; filename="contrato.pdf"; filename*=UTF-8''contrato.pdf`,
      });
      expect(documentsService.getDownload).toHaveBeenCalledWith('doc-1', makeJwtPayload());
      expect(result).toBeInstanceOf(StreamableFile);
    });

    it('throws NotFoundException when the document does not exist', async () => {
      documentsService.getDownload.mockRejectedValue(new NotFoundException());
      const res = { set: jest.fn(), once: jest.fn() } as unknown as Response;

      await expect(controller.download('missing', makeJwtPayload(), res, jest.fn())).rejects.toThrow(
        NotFoundException,
      );
      expect(res.set).not.toHaveBeenCalled();
    });
  });
});
