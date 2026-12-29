import { Test, type TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { DOSSIE_STATUS, Department, Document, Dossie, NIVEL_ACESSO, ROLE } from '@ged/database';
import { ClassesService } from '../../classes/classes.service';
import { STORAGE_SERVICE, type IStorageService } from '../../storage/interfaces/storage.interface';
import { DOCUMENT_REPOSITORY } from '../interfaces/document-repository.interface';
import type { IDocumentRepository } from '../interfaces/document-repository.interface';
import { UploadDocumentUseCase, type UploadDocumentData } from './upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from './apply-document-confidentiality.use-case';
import { PROTOCOLO_REPOSITORY } from '../protocolo/protocolo.repository';
import type { JwtPayload } from '@ged/types';
import { ModoUsoService } from '../../modo-uso/modo-uso.service';
import { TiposDocumentaisService } from '../../tipos-documentais/tipos-documentais.service';
import { contaDoToken } from '../../../../test/fakes/acesso.fakes';

// Modo RED: Classe opcional. A obrigatoriedade no GED é coberta em
// test/integration/classificar-documentos.integration.spec.ts.
const modoRed = { permite: jest.fn(async (modos: readonly string[]) => modos.includes('RED')) };

const makeJwtPayload = (overrides: Partial<JwtPayload> = {}): JwtPayload => ({
  sub: 'user-1',
  email: 'user@ged.local',
  role: ROLE.ADMIN,
  ...overrides,
});

const makeDepartment = (overrides: Partial<Department> = {}): Department =>
  ({ id: 'dept-1', nome: 'Financeiro', isActive: true, ...overrides }) as Department;

const CLASSIFICACAO = { classeId: 'classe-1', temporalidadeId: 'temporalidade-1' };

const makeDossie = (overrides: Partial<Dossie> = {}): Dossie =>
  ({
    id: 'dossie-1',
    departamentoId: 'dept-1',
    classeId: 'classe-7',
    temporalidadeId: 'temporalidade-7',
    ...overrides,
  }) as Dossie;

const makeFile = (overrides: Partial<Express.Multer.File> = {}): Express.Multer.File =>
  ({
    buffer: Buffer.from('%PDF-1.4'),
    originalname: 'contrato.pdf',
    mimetype: 'application/pdf',
    size: 8,
    ...overrides,
  }) as Express.Multer.File;

const makeUploadData = (overrides: Partial<UploadDocumentData> = {}): UploadDocumentData => ({
  nome: 'Contrato de prestação de serviço',
  nivelAcesso: NIVEL_ACESSO.RESTRITO,
  departamentoId: 'dept-1',
  classeId: 'classe-1',
  origem: 'NATO_DIGITAL',
  tipoDocumentalId: 'tipo-1',
  actingUser: makeJwtPayload(),
  ...overrides,
});

const makeDocument = (overrides: Partial<Document> = {}): Document =>
  ({ id: 'doc-1', nome: 'Contrato', nivelAcesso: NIVEL_ACESSO.RESTRITO, ...overrides }) as Document;

describe('UploadDocumentUseCase', () => {
  let useCase: UploadDocumentUseCase;
  let documentRepository: jest.Mocked<IDocumentRepository>;
  let storageService: jest.Mocked<IStorageService>;
  let departmentRepo: jest.Mocked<Repository<Department>>;
  let classesService: jest.Mocked<
    Pick<ClassesService, 'resolverClassificacao' | 'temporalidadeVigente'>
  >;
  let dossieRepo: jest.Mocked<Repository<Dossie>>;
  let applyConfidentiality: jest.Mocked<Pick<ApplyDocumentConfidentialityUseCase, 'execute'>>;
  let manager: {
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    findOneOrFail: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };

  beforeEach(async () => {
    documentRepository = {
      findAll: jest.fn(),
      count: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      restaurarDaLixeira: jest.fn(),
      findExpiradosNaLixeira: jest.fn(),
      apagarSeExpirado: jest.fn(),
      findNomes: jest.fn(),
      atualizarSePedidoPendente: jest.fn(),
    };

    storageService = {
      save: jest.fn(),
      getStream: jest.fn(),
      delete: jest.fn(),
    };

    departmentRepo = { findOne: jest.fn() } as unknown as jest.Mocked<Repository<Department>>;
    classesService = { resolverClassificacao: jest.fn(), temporalidadeVigente: jest.fn() };
    dossieRepo = { findOne: jest.fn() } as unknown as jest.Mocked<Repository<Dossie>>;

    manager = {
      create: jest.fn((_entity: unknown, data: unknown) => data),
      save: jest.fn(),
      update: jest.fn(),
      findOneOrFail: jest.fn(),
    };
    dataSource = {
      transaction: jest.fn((cb: (manager: unknown) => unknown) => cb(manager)),
    };
    applyConfidentiality = { execute: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UploadDocumentUseCase,
        { provide: ModoUsoService, useValue: modoRed },
        {
          provide: TiposDocumentaisService,
          useValue: { assertSelecionavel: jest.fn().mockResolvedValue(undefined) },
        },
        { provide: DOCUMENT_REPOSITORY, useValue: documentRepository },
        { provide: STORAGE_SERVICE, useValue: storageService },
        { provide: getRepositoryToken(Department), useValue: departmentRepo },
        { provide: ClassesService, useValue: classesService },
        { provide: getRepositoryToken(Dossie), useValue: dossieRepo },
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: ApplyDocumentConfidentialityUseCase, useValue: applyConfidentiality },
        { provide: PROTOCOLO_REPOSITORY, useValue: { proximaSequencia: jest.fn().mockResolvedValue(1) } },
        contaDoToken,
      ],
    }).compile();

    useCase = module.get(UploadDocumentUseCase);
  });

  describe('happy path', () => {
    beforeEach(() => {
      manager.save.mockResolvedValue({ id: 'doc-1' });
      applyConfidentiality.execute.mockResolvedValue({
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
      });
      manager.findOneOrFail.mockResolvedValue(makeDocument());
    });

    it('saves the file to storage then creates the document row inside a transaction', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      classesService.resolverClassificacao.mockResolvedValue(CLASSIFICACAO);
      storageService.save.mockResolvedValue({ chave: 'drive-file-id', tamanho: 8 });

      const file = makeFile();
      const { document: result } = await useCase.execute(makeUploadData(), file);

      expect(storageService.save).toHaveBeenCalledWith({
        buffer: file.buffer,
        originalName: file.originalname,
        mimeType: file.mimetype,
      });
      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(manager.create).toHaveBeenCalledWith(
        Document,
        expect.objectContaining({
          nome: 'Contrato de prestação de serviço',
          descricao: null,
          validade: null,
          nivelAcesso: 'RESTRITO',
          departamentoId: 'dept-1',
          classeId: 'classe-1',
          temporalidadeId: 'temporalidade-1',
          dossieId: null,
          fase: 'CORRENTE',
          arquivoNome: 'contrato.pdf',
          arquivoChave: 'drive-file-id',
          arquivoMimeType: 'application/pdf',
          arquivoTamanho: 8,
        }),
      );
      expect(manager.save).toHaveBeenCalledWith(
        Document,
        expect.objectContaining({ nome: 'Contrato de prestação de serviço' }),
      );
      expect(result).toEqual(makeDocument());
    });

    it('should store the very day informed as validade, whatever the process time zone', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      classesService.resolverClassificacao.mockResolvedValue(CLASSIFICACAO);
      storageService.save.mockResolvedValue({ chave: 'drive-file-id', tamanho: 8 });

      await useCase.execute(makeUploadData({ validade: '2030-01-01' }), makeFile());

      expect(manager.create).toHaveBeenCalledWith(
        Document,
        expect.objectContaining({ validade: new Date(2030, 0, 1) }),
      );
    });

    it('defaults destaque and exigeCadastro to false when not provided', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      classesService.resolverClassificacao.mockResolvedValue(CLASSIFICACAO);
      storageService.save.mockResolvedValue({ chave: 'drive-file-id', tamanho: 8 });

      await useCase.execute(makeUploadData(), makeFile());

      expect(manager.create).toHaveBeenCalledWith(
        Document,
        expect.objectContaining({ destaque: false, exigeCadastro: false }),
      );
    });

    it('passes destaque and exigeCadastro through when explicitly provided', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      classesService.resolverClassificacao.mockResolvedValue(CLASSIFICACAO);
      storageService.save.mockResolvedValue({ chave: 'drive-file-id', tamanho: 8 });

      await useCase.execute(
        makeUploadData({ destaque: true, exigeCadastro: true }),
        makeFile(),
      );

      expect(manager.create).toHaveBeenCalledWith(
        Document,
        expect.objectContaining({ destaque: true, exigeCadastro: true }),
      );
    });

    it('validates the dossiê when provided and belonging to the same department', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      dossieRepo.findOne.mockResolvedValue(makeDossie());
      storageService.save.mockResolvedValue({ chave: 'drive-file-id', tamanho: 8 });

      await useCase.execute(makeUploadData({ classeId: undefined, dossieId: 'dossie-1' }), makeFile());

      expect(manager.create).toHaveBeenCalledWith(
        Document,
        expect.objectContaining({
          dossieId: 'dossie-1',
          classeId: null,
          temporalidadeId: 'temporalidade-7',
        }),
      );
    });

    it('fixes the vigente Temporalidade of the Classe do Dossiê when the Dossiê has none fixed', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      dossieRepo.findOne.mockResolvedValue(makeDossie({ temporalidadeId: null }));
      classesService.temporalidadeVigente.mockResolvedValue('temporalidade-7-v2');
      storageService.save.mockResolvedValue({ chave: 'drive-file-id', tamanho: 8 });

      await useCase.execute(makeUploadData({ classeId: undefined, dossieId: 'dossie-1' }), makeFile());

      expect(classesService.temporalidadeVigente).toHaveBeenCalledWith('classe-7');
      expect(manager.create).toHaveBeenCalledWith(
        Document,
        expect.objectContaining({ classeId: null, temporalidadeId: 'temporalidade-7-v2' }),
      );
    });
  });

  describe('upload apenas para o repositório', () => {
    beforeEach(() => {
      manager.save.mockResolvedValue({ id: 'doc-1' });
      applyConfidentiality.execute.mockResolvedValue({
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
      });
      manager.findOneOrFail.mockResolvedValue(makeDocument());
      storageService.save.mockResolvedValue({ chave: 'drive-file-id', tamanho: 8 });
    });

    it('creates the document with null departamentoId/classeId without consulting the FK repositories', async () => {
      await useCase.execute(
        makeUploadData({ departamentoId: undefined, classeId: undefined }),
        makeFile(),
      );

      expect(departmentRepo.findOne).not.toHaveBeenCalled();
      expect(classesService.resolverClassificacao).not.toHaveBeenCalled();
      expect(manager.create).toHaveBeenCalledWith(
        Document,
        expect.objectContaining({ departamentoId: null, classeId: null, temporalidadeId: null }),
      );
    });

    it('records criadoPor as the acting user', async () => {
      const actingUser = makeJwtPayload({ sub: 'uploader-1' });

      await useCase.execute(
        makeUploadData({ departamentoId: undefined, classeId: undefined, actingUser }),
        makeFile(),
      );

      expect(manager.create).toHaveBeenCalledWith(
        Document,
        expect.objectContaining({ criadoPor: 'uploader-1' }),
      );
    });

    it('derives nome from the uploaded file name (without extension) when nome is omitted', async () => {
      await useCase.execute(
        makeUploadData({ nome: undefined, departamentoId: undefined, classeId: undefined }),
        makeFile({ originalname: 'Relatório Financeiro.pdf' }),
      );

      expect(manager.create).toHaveBeenCalledWith(
        Document,
        expect.objectContaining({ nome: 'Relatório Financeiro' }),
      );
    });

    it('keeps the explicit nome when provided', async () => {
      await useCase.execute(
        makeUploadData({ nome: 'Nome escolhido', departamentoId: undefined, classeId: undefined }),
        makeFile({ originalname: 'arquivo-original.pdf' }),
      );

      expect(manager.create).toHaveBeenCalledWith(
        Document,
        expect.objectContaining({ nome: 'Nome escolhido' }),
      );
    });

    it('throws BadRequestException when classeId is provided without departamentoId', async () => {
      await expect(
        useCase.execute(makeUploadData({ departamentoId: undefined }), makeFile()),
      ).rejects.toThrow(
        new BadRequestException('Informe o departamento ao classificar o documento'),
      );
      expect(storageService.save).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when dossieId is provided without departamentoId', async () => {
      await expect(
        useCase.execute(
          makeUploadData({ departamentoId: undefined, classeId: undefined, dossieId: 'dossie-1' }),
          makeFile(),
        ),
      ).rejects.toThrow(
        new BadRequestException('Informe o departamento ao vincular o documento a um dossiê'),
      );
      expect(storageService.save).not.toHaveBeenCalled();
    });
  });

  describe('FK validation failures (must not touch storage)', () => {
    it('throws BadRequestException when departamento does not exist', async () => {
      departmentRepo.findOne.mockResolvedValue(null);

      await expect(useCase.execute(makeUploadData(), makeFile())).rejects.toThrow(
        new BadRequestException('Departamento não encontrado'),
      );
      expect(storageService.save).not.toHaveBeenCalled();
    });

    it('propagates the classification error when the Classe is not classificável', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      classesService.resolverClassificacao.mockRejectedValue(
        new BadRequestException('A Classe não está disponível para este departamento'),
      );

      await expect(useCase.execute(makeUploadData(), makeFile())).rejects.toThrow(
        new BadRequestException('A Classe não está disponível para este departamento'),
      );
      expect(classesService.resolverClassificacao).toHaveBeenCalledWith('classe-1', 'dept-1');
      expect(storageService.save).not.toHaveBeenCalled();
    });

    it('rejects a Classe própria for a document uploaded into a Dossiê', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());

      await expect(
        useCase.execute(makeUploadData({ dossieId: 'dossie-1' }), makeFile()),
      ).rejects.toThrow(new BadRequestException('Documento em Dossiê usa a Classe do Dossiê'));
      expect(storageService.save).not.toHaveBeenCalled();
    });

    it('should refuse with 409 when protocolando into an encerrado Dossiê', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      dossieRepo.findOne.mockResolvedValue(makeDossie({ status: DOSSIE_STATUS.ENCERRADO }));

      await expect(
        useCase.execute(makeUploadData({ classeId: undefined, dossieId: 'dossie-1' }), makeFile()),
      ).rejects.toThrow(
        new ConflictException('Dossiê encerrado não recebe documentos: reabra o Dossiê antes'),
      );
      expect(storageService.save).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when dossiê does not exist', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      dossieRepo.findOne.mockResolvedValue(null);

      await expect(
        useCase.execute(makeUploadData({ classeId: undefined, dossieId: 'dossie-1' }), makeFile()),
      ).rejects.toThrow(new BadRequestException('Dossiê não encontrado'));
      expect(storageService.save).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when dossiê belongs to a different departamento', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      dossieRepo.findOne.mockResolvedValue(makeDossie({ departamentoId: 'dept-2' }));

      await expect(
        useCase.execute(makeUploadData({ classeId: undefined, dossieId: 'dossie-1' }), makeFile()),
      ).rejects.toThrow(
        new BadRequestException('O dossiê deve pertencer ao mesmo departamento do documento'),
      );
      expect(storageService.save).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when the document is less restricted than its dossiê', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      dossieRepo.findOne.mockResolvedValue(makeDossie({ nivelAcesso: NIVEL_ACESSO.SIGILOSO }));

      await expect(
        useCase.execute(
          makeUploadData({
            classeId: undefined,
            dossieId: 'dossie-1',
            nivelAcesso: NIVEL_ACESSO.RESTRITO,
          }),
          makeFile(),
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'O nível de acesso do documento não pode ser menos restrito que o do dossiê que o contém (Sigiloso)',
        ),
      );
      expect(storageService.save).not.toHaveBeenCalled();
    });
  });

  describe('compensating delete', () => {
    it('deletes the just-uploaded file and rethrows when the DB write fails', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      classesService.resolverClassificacao.mockResolvedValue(CLASSIFICACAO);
      storageService.save.mockResolvedValue({ chave: 'drive-file-id', tamanho: 8 });
      const dbError = new Error('DB write failed');
      manager.save.mockRejectedValue(dbError);

      await expect(useCase.execute(makeUploadData(), makeFile())).rejects.toThrow(dbError);

      expect(storageService.delete).toHaveBeenCalledWith('drive-file-id');
    });

    it('deletes the just-uploaded file and rethrows when ApplyDocumentConfidentialityUseCase denies the request', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      classesService.resolverClassificacao.mockResolvedValue(CLASSIFICACAO);
      storageService.save.mockResolvedValue({ chave: 'drive-file-id', tamanho: 8 });
      manager.save.mockResolvedValue({ id: 'doc-1' });
      const forbidden = new ForbiddenException(
        'Você não tem permissão para gerenciar o nível de acesso deste documento',
      );
      applyConfidentiality.execute.mockRejectedValue(forbidden);

      await expect(useCase.execute(makeUploadData(), makeFile())).rejects.toThrow(forbidden);

      expect(storageService.delete).toHaveBeenCalledWith('drive-file-id');
      expect(manager.update).not.toHaveBeenCalled();
    });
  });

  describe('storage indisponível', () => {
    it('should throw ServiceUnavailableException with a clear message when the storage fails to save', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      classesService.resolverClassificacao.mockResolvedValue(CLASSIFICACAO);
      storageService.save.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:443'));

      const result = useCase.execute(makeUploadData(), makeFile());

      await expect(result).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(result).rejects.toThrow('Storage indisponível, tente novamente');
      expect(manager.save).not.toHaveBeenCalled();
      expect(storageService.delete).not.toHaveBeenCalled();
    });
  });

  describe('confidentiality wiring', () => {
    it('calls ApplyDocumentConfidentialityUseCase with the new document id, forwards grant fields and actingUser, inside the same transaction manager', async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      classesService.resolverClassificacao.mockResolvedValue(CLASSIFICACAO);
      storageService.save.mockResolvedValue({ chave: 'drive-file-id', tamanho: 8 });
      manager.save.mockResolvedValue({ id: 'doc-1' });
      applyConfidentiality.execute.mockResolvedValue({
        nivelAcesso: NIVEL_ACESSO.SIGILOSO,
      });
      manager.findOneOrFail.mockResolvedValue(
        makeDocument({ nivelAcesso: NIVEL_ACESSO.SIGILOSO }),
      );
      const actingUser = makeJwtPayload({ sub: 'uploader-1' });

      const data = makeUploadData({
        nivelAcesso: NIVEL_ACESSO.SIGILOSO,
        accessUserIds: ['other-user'],
        actingUser,
      });

      const { document: result } = await useCase.execute(data, makeFile());

      expect(applyConfidentiality.execute).toHaveBeenCalledWith(
        {
          documentId: 'doc-1',
          departamentoId: data.departamentoId,
          nivelAtual: null,
          requestedNivelAcesso: NIVEL_ACESSO.SIGILOSO,
          requestedAdicionais: undefined,
          requestedAccessUserIds: ['other-user'],
          actingUser,
        },
        manager,
      );
      // Resolved value from the use-case is what gets persisted, not necessarily the request.
      expect(manager.update).toHaveBeenCalledWith(Document, 'doc-1', {
        nivelAcesso: NIVEL_ACESSO.SIGILOSO,
      });
      expect(result.nivelAcesso).toBe(NIVEL_ACESSO.SIGILOSO);
    });

    it("persists the nivelAcesso resolved by the use-case even when it differs from what was requested", async () => {
      departmentRepo.findOne.mockResolvedValue(makeDepartment());
      classesService.resolverClassificacao.mockResolvedValue(CLASSIFICACAO);
      storageService.save.mockResolvedValue({ chave: 'drive-file-id', tamanho: 8 });
      manager.save.mockResolvedValue({ id: 'doc-1' });
      // A caller without manage rights requesting nothing beyond the default resolves to
      // RESTRITO regardless of what (if anything) was requested.
      applyConfidentiality.execute.mockResolvedValue({
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
      });
      const finalDocument = makeDocument({ nivelAcesso: NIVEL_ACESSO.RESTRITO });
      manager.findOneOrFail.mockResolvedValue(finalDocument);

      const { document: result } = await useCase.execute(
        makeUploadData({ nivelAcesso: undefined }),
        makeFile(),
      );

      expect(manager.update).toHaveBeenCalledWith(Document, 'doc-1', {
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
      });
      expect(result).toEqual(finalDocument);
    });
  });
});
