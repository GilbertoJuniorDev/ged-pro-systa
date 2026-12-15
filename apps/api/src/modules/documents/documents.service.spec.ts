import { Test, type TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import {
  NIVEL_ACESSO,
  DOCUMENT_FASE,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  DocumentSeries,
  Dossie,
  ROLE,
} from '@ged/database';
import type { UserDepartment } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { STORAGE_SERVICE, type IStorageService } from '../storage/interfaces/storage.interface';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { DocumentsService } from './documents.service';
import { DOCUMENT_REPOSITORY } from './interfaces/document-repository.interface';
import type { IDocumentRepository } from './interfaces/document-repository.interface';
import { UploadDocumentUseCase } from './use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from './use-cases/apply-document-confidentiality.use-case';

const makeJwtPayload = (overrides: Partial<JwtPayload> = {}): JwtPayload => ({
  sub: 'user-1',
  email: 'user@ged.local',
  role: ROLE.ADMIN,
  ...overrides,
});

const makeUserDepartment = (departamentoId: string): UserDepartment =>
  ({ departamentoId }) as UserDepartment;

const makeSerie = (overrides: Partial<DocumentSeries> = {}): DocumentSeries =>
  ({
    id: 'serie-1',
    codigo: 'FIN-01',
    departamentoId: 'dept-1',
    prazoCorrenteMeses: 6,
    prazoIntermediarioMeses: 12,
    ...overrides,
  }) as DocumentSeries;

// `validade`, `faseCorrenteDesde` and `faseIntermediarioDesde` are Postgres `date`
// columns: TypeORM/pg returns them as 'YYYY-MM-DD' strings, not Date objects (unlike the
// `timestamp` columns createdAt/updatedAt). Fixtures mirror that real shape so the
// toResponseDto tests exercise what actually flows through in production.
type DocumentOverrides = Partial<
  Omit<Document, 'faseCorrenteDesde' | 'faseIntermediarioDesde' | 'validade'>
> & {
  faseCorrenteDesde?: string;
  faseIntermediarioDesde?: string | null;
  validade?: string | null;
};

const makeDocument = (overrides: DocumentOverrides = {}): Document =>
  ({
    id: 'doc-1',
    nome: 'Contrato',
    descricao: null,
    validade: null,
    nivelAcesso: NIVEL_ACESSO.RESTRITO,
    departamentoId: 'dept-1',
    serieId: 'serie-1',
    dossieId: null,
    fase: DOCUMENT_FASE.CORRENTE,
    faseCorrenteDesde: '2026-01-01',
    faseIntermediarioDesde: null,
    arquivoNome: 'contrato.pdf',
    arquivoChave: 'drive-file-id',
    arquivoMimeType: 'application/pdf',
    arquivoTamanho: 1024,
    isActive: true,
    destaque: false,
    exigeCadastro: false,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    serie: makeSerie(),
    ...overrides,
  }) as unknown as Document;

describe('DocumentsService', () => {
  let service: DocumentsService;
  let documentRepository: jest.Mocked<IDocumentRepository>;
  let storageService: jest.Mocked<IStorageService>;
  let uploadDocumentUseCase: jest.Mocked<Pick<UploadDocumentUseCase, 'execute'>>;
  let documentSeriesRepo: jest.Mocked<Repository<DocumentSeries>>;
  let dossieRepo: jest.Mocked<Repository<Dossie>>;
  let userDepartmentsService: jest.Mocked<Pick<UserDepartmentsService, 'findByUserId'>>;
  let applyConfidentiality: jest.Mocked<Pick<ApplyDocumentConfidentialityUseCase, 'execute'>>;
  let documentAccessDepartmentRepo: jest.Mocked<
    Pick<Repository<DocumentAccessDepartment>, 'exists' | 'find'>
  >;
  let documentAccessUserRepo: jest.Mocked<Pick<Repository<DocumentAccessUser>, 'exists' | 'find'>>;
  let manager: { update: jest.Mock; findOneOrFail: jest.Mock };
  let dataSource: jest.Mocked<Pick<DataSource, 'transaction'>>;

  beforeEach(async () => {
    documentRepository = {
      findAll: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };

    userDepartmentsService = { findByUserId: jest.fn() };

    storageService = {
      save: jest.fn(),
      getStream: jest.fn(),
      delete: jest.fn(),
    };

    uploadDocumentUseCase = { execute: jest.fn() };

    documentSeriesRepo = {
      findOne: jest.fn(),
    } as unknown as jest.Mocked<Repository<DocumentSeries>>;
    dossieRepo = { findOne: jest.fn() } as unknown as jest.Mocked<Repository<Dossie>>;

    applyConfidentiality = { execute: jest.fn() };
    documentAccessDepartmentRepo = { exists: jest.fn(), find: jest.fn() };
    documentAccessUserRepo = { exists: jest.fn(), find: jest.fn() };
    manager = { update: jest.fn(), findOneOrFail: jest.fn() };
    dataSource = {
      transaction: jest.fn(
        async (cb: (manager: EntityManager) => Promise<unknown>) =>
          cb(manager as unknown as EntityManager),
      ),
    } as unknown as jest.Mocked<Pick<DataSource, 'transaction'>>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DocumentsService,
        { provide: DOCUMENT_REPOSITORY, useValue: documentRepository },
        { provide: STORAGE_SERVICE, useValue: storageService },
        { provide: UploadDocumentUseCase, useValue: uploadDocumentUseCase },
        { provide: getRepositoryToken(DocumentSeries), useValue: documentSeriesRepo },
        { provide: getRepositoryToken(Dossie), useValue: dossieRepo },
        {
          provide: getRepositoryToken(DocumentAccessDepartment),
          useValue: documentAccessDepartmentRepo,
        },
        { provide: getRepositoryToken(DocumentAccessUser), useValue: documentAccessUserRepo },
        { provide: UserDepartmentsService, useValue: userDepartmentsService },
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: ApplyDocumentConfidentialityUseCase, useValue: applyConfidentiality },
      ],
    }).compile();

    service = module.get(DocumentsService);
  });

  describe('findOne', () => {
    it('returns the document when found', async () => {
      const document = makeDocument();
      documentRepository.findById.mockResolvedValue(document);

      const result = await service.findOne('doc-1');

      expect(result).toEqual(document);
    });

    it('throws NotFoundException when the document does not exist', async () => {
      documentRepository.findById.mockResolvedValue(null);

      await expect(service.findOne('missing')).rejects.toThrow(
        new NotFoundException('Documento não encontrado'),
      );
    });

    it('returns the document for an ADMIN regardless of departamento', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument({ departamentoId: 'dept-9' }));

      const result = await service.findOne('doc-1', makeJwtPayload({ role: ROLE.ADMIN }));

      expect(result.departamentoId).toBe('dept-9');
      expect(userDepartmentsService.findByUserId).not.toHaveBeenCalled();
    });

    it('returns the document for a VIEWER of the same departamento', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument({ departamentoId: 'dept-1' }));
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);

      const result = await service.findOne(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result.departamentoId).toBe('dept-1');
      expect(userDepartmentsService.findByUserId).toHaveBeenCalledWith('viewer-1');
      expect(documentAccessDepartmentRepo.exists).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when a VIEWER accesses a RESTRITO document outside their departamentos and without a grant', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument({ departamentoId: 'dept-2' }));
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessDepartmentRepo.exists.mockResolvedValue(false);

      await expect(
        service.findOne('doc-1', makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER })),
      ).rejects.toThrow(new NotFoundException('Documento não encontrado'));
    });

    it('returns a RESTRITO document to a VIEWER outside their own departamento when granted via document_access_departments', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument({ departamentoId: 'dept-2' }));
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessDepartmentRepo.exists.mockResolvedValue(true);

      const result = await service.findOne(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result.departamentoId).toBe('dept-2');
      expect(documentAccessDepartmentRepo.exists).toHaveBeenCalledWith({
        where: { documentId: 'doc-1', departamentoId: In(['dept-1']) },
      });
    });

    it('returns a PUBLICO document to any authenticated VIEWER, even with zero departamentos', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ departamentoId: 'dept-2', nivelAcesso: NIVEL_ACESSO.PUBLICO }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([]);

      const result = await service.findOne(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result.nivelAcesso).toBe(NIVEL_ACESSO.PUBLICO);
      expect(documentAccessDepartmentRepo.exists).not.toHaveBeenCalled();
      expect(documentAccessUserRepo.exists).not.toHaveBeenCalled();
    });

    it('returns a SIGILOSO document to a VIEWER with a matching document_access_users grant', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({
          departamentoId: 'dept-2',
          nivelAcesso: NIVEL_ACESSO.SIGILOSO,
        }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessUserRepo.exists.mockResolvedValue(true);

      const result = await service.findOne(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result.nivelAcesso).toBe(NIVEL_ACESSO.SIGILOSO);
      expect(documentAccessUserRepo.exists).toHaveBeenCalledWith({
        where: { documentId: 'doc-1', usuarioId: 'viewer-1' },
      });
      expect(documentAccessDepartmentRepo.exists).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when a VIEWER lacks a document_access_users grant for a SIGILOSO document', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({
          departamentoId: 'dept-2',
          nivelAcesso: NIVEL_ACESSO.SIGILOSO,
        }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessUserRepo.exists.mockResolvedValue(false);

      await expect(
        service.findOne('doc-1', makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER })),
      ).rejects.toThrow(new NotFoundException('Documento não encontrado'));
    });

    it('grants access to a RESTRITO document with no departamento when criadoPor matches the scope user', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ departamentoId: null, serieId: null, criadoPor: 'viewer-1' }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([]);

      const result = await service.findOne(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result.departamentoId).toBeNull();
      expect(documentAccessDepartmentRepo.exists).not.toHaveBeenCalled();
    });

    it('denies access to a RESTRITO document with no departamento when criadoPor is a different user', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ departamentoId: null, serieId: null, criadoPor: 'other-user' }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([]);
      documentAccessDepartmentRepo.exists.mockResolvedValue(false);

      await expect(
        service.findOne('doc-1', makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER })),
      ).rejects.toThrow(new NotFoundException('Documento não encontrado'));
    });
  });

  describe('findAll', () => {
    const emptyPage = { data: [], total: 0, page: 1, limit: 20 };

    it('passes accessScope: null (no restriction) for an ADMIN', async () => {
      documentRepository.findAll.mockResolvedValue(emptyPage);

      await service.findAll({}, makeJwtPayload({ role: ROLE.ADMIN }));

      expect(userDepartmentsService.findByUserId).not.toHaveBeenCalled();
      expect(documentRepository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ accessScope: null }),
      );
    });

    it("passes a VIEWER's id and departamentos as accessScope", async () => {
      documentRepository.findAll.mockResolvedValue(emptyPage);
      userDepartmentsService.findByUserId.mockResolvedValue([
        makeUserDepartment('dept-1'),
        makeUserDepartment('dept-3'),
      ]);

      await service.findAll({}, makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }));

      expect(documentRepository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({
          accessScope: { userId: 'viewer-1', userDepartamentoIds: ['dept-1', 'dept-3'] },
        }),
      );
    });

    it('still queries the repository (no more empty-page short-circuit) for a VIEWER with zero departamentos', async () => {
      documentRepository.findAll.mockResolvedValue({ data: [], total: 0, page: 2, limit: 10 });
      userDepartmentsService.findByUserId.mockResolvedValue([]);

      const result = await service.findAll(
        { page: 2, limit: 10 },
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(documentRepository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({
          accessScope: { userId: 'viewer-1', userDepartamentoIds: [] },
        }),
      );
      expect(result).toEqual({ data: [], total: 0, page: 2, limit: 10 });
    });

    it('throws BadRequestException when both dossieId and semDossie are provided', async () => {
      await expect(
        service.findAll(
          { dossieId: 'dossie-1', semDossie: true },
          makeJwtPayload({ role: ROLE.ADMIN }),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(documentRepository.findAll).not.toHaveBeenCalled();
    });

    it('forwards semDossie to the repository', async () => {
      documentRepository.findAll.mockResolvedValue(emptyPage);

      await service.findAll({ semDossie: true }, makeJwtPayload({ role: ROLE.ADMIN }));

      expect(documentRepository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ semDossie: true }),
      );
    });

    it('forwards search to the repository', async () => {
      documentRepository.findAll.mockResolvedValue(emptyPage);

      await service.findAll({ search: 'contrato' }, makeJwtPayload({ role: ROLE.ADMIN }));

      expect(documentRepository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ search: 'contrato' }),
      );
    });
  });

  describe('upload', () => {
    it('delegates to UploadDocumentUseCase', async () => {
      const created = makeDocument();
      uploadDocumentUseCase.execute.mockResolvedValue(created);
      const dto = {
        nome: 'Contrato',
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        departamentoId: 'dept-1',
        serieId: 'serie-1',
        actingUser: makeJwtPayload(),
      };
      const file = { originalname: 'x.pdf' } as Express.Multer.File;

      const result = await service.upload(dto, file);

      expect(uploadDocumentUseCase.execute).toHaveBeenCalledWith(dto, file);
      expect(result).toEqual(created);
    });

    it('forwards destaque and exigeCadastro to the use case when provided', async () => {
      const created = makeDocument({ destaque: true, exigeCadastro: true });
      uploadDocumentUseCase.execute.mockResolvedValue(created);
      const dto = {
        nome: 'Contrato',
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        departamentoId: 'dept-1',
        serieId: 'serie-1',
        destaque: true,
        exigeCadastro: true,
        actingUser: makeJwtPayload(),
      };
      const file = { originalname: 'x.pdf' } as Express.Multer.File;

      const result = await service.upload(dto, file);

      expect(uploadDocumentUseCase.execute).toHaveBeenCalledWith(dto, file);
      expect(result.destaque).toBe(true);
      expect(result.exigeCadastro).toBe(true);
    });

    it('throws ForbiddenException when a non-privileged user uploads to a department outside their scope', async () => {
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-2')]);
      const dto = {
        nome: 'Contrato',
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        departamentoId: 'dept-1',
        serieId: 'serie-1',
        actingUser: makeJwtPayload({ role: ROLE.VIEWER }),
      };
      const file = { originalname: 'x.pdf' } as Express.Multer.File;

      await expect(service.upload(dto, file)).rejects.toThrow(ForbiddenException);
      expect(uploadDocumentUseCase.execute).not.toHaveBeenCalled();
    });

    it('allows a non-privileged user to upload to a department within their scope', async () => {
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      const created = makeDocument();
      uploadDocumentUseCase.execute.mockResolvedValue(created);
      const dto = {
        nome: 'Contrato',
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        departamentoId: 'dept-1',
        serieId: 'serie-1',
        actingUser: makeJwtPayload({ role: ROLE.VIEWER }),
      };
      const file = { originalname: 'x.pdf' } as Express.Multer.File;

      const result = await service.upload(dto, file);

      expect(uploadDocumentUseCase.execute).toHaveBeenCalledWith(dto, file);
      expect(result).toEqual(created);
    });

    it('does not throw Forbidden when departamentoId is omitted (upload só repositório) for a non-privileged user', async () => {
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-2')]);
      const created = makeDocument({ departamentoId: null, serieId: null });
      uploadDocumentUseCase.execute.mockResolvedValue(created);
      const dto = {
        actingUser: makeJwtPayload({ role: ROLE.VIEWER }),
      };
      const file = { originalname: 'x.pdf' } as Express.Multer.File;

      const result = await service.upload(dto, file);

      expect(uploadDocumentUseCase.execute).toHaveBeenCalledWith(dto, file);
      expect(result).toEqual(created);
    });
  });

  describe('update', () => {
    it('throws NotFoundException when the document does not exist', async () => {
      documentRepository.findById.mockResolvedValue(null);

      await expect(
        service.update('missing', { nome: 'Novo nome' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when the new série does not exist', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      documentSeriesRepo.findOne.mockResolvedValue(null);

      await expect(
        service.update('doc-1', { serieId: 'serie-2' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(new BadRequestException('Série não encontrada'));
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when the new série belongs to a different departamento', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      documentSeriesRepo.findOne.mockResolvedValue(makeSerie({ id: 'serie-2', departamentoId: 'dept-2' }));

      await expect(
        service.update('doc-1', { serieId: 'serie-2' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(
        new BadRequestException('A série deve pertencer ao mesmo departamento do documento'),
      );
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when the new dossiê does not exist', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      dossieRepo.findOne.mockResolvedValue(null);

      await expect(
        service.update('doc-1', { dossieId: 'dossie-1' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(new BadRequestException('Dossiê não encontrado'));
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when the new dossiê belongs to a different departamento', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      dossieRepo.findOne.mockResolvedValue({ id: 'dossie-1', departamentoId: 'dept-2' } as Dossie);

      await expect(
        service.update('doc-1', { dossieId: 'dossie-1' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(
        new BadRequestException('O dossiê deve pertencer ao mesmo departamento do documento'),
      );
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when lowering the document below its dossiê level', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument({ dossieId: 'dossie-1' }));
      dossieRepo.findOne.mockResolvedValue({
        id: 'dossie-1',
        departamentoId: 'dept-1',
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
      } as Dossie);

      await expect(
        service.update(
          'doc-1',
          { nivelAcesso: NIVEL_ACESSO.PUBLICO },
          makeJwtPayload({ role: ROLE.ADMIN }),
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'O nível de acesso do documento não pode ser menos restrito que o do dossiê que o contém (Restrito)',
        ),
      );
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when lowering the level while resending the same dossiê', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument({ dossieId: 'dossie-1' }));
      dossieRepo.findOne.mockResolvedValue({
        id: 'dossie-1',
        departamentoId: 'dept-1',
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
      } as Dossie);

      await expect(
        service.update(
          'doc-1',
          { dossieId: 'dossie-1', nivelAcesso: NIVEL_ACESSO.PUBLICO },
          makeJwtPayload({ role: ROLE.ADMIN }),
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'O nível de acesso do documento não pode ser menos restrito que o do dossiê que o contém (Restrito)',
        ),
      );
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when moving the document into a more restricted dossiê', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      dossieRepo.findOne.mockResolvedValue({
        id: 'dossie-2',
        departamentoId: 'dept-1',
        nivelAcesso: NIVEL_ACESSO.SIGILOSO,
      } as Dossie);

      await expect(
        service.update('doc-1', { dossieId: 'dossie-2' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(
        new BadRequestException(
          'O nível de acesso do documento não pode ser menos restrito que o do dossiê que o contém (Sigiloso)',
        ),
      );
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('adopts the série departamento when classifying a document with departamentoId null', async () => {
      const current = makeDocument({ departamentoId: null, serieId: null });
      const serie = makeSerie({ id: 'serie-9', departamentoId: 'dept-9' });
      const updated = makeDocument({ departamentoId: 'dept-9', serieId: 'serie-9' });
      documentRepository.findById.mockResolvedValue(current);
      documentSeriesRepo.findOne.mockResolvedValue(serie);
      manager.findOneOrFail.mockResolvedValue(updated);

      const result = await service.update(
        'doc-1',
        { serieId: 'serie-9' },
        makeJwtPayload({ role: ROLE.ADMIN }),
      );

      expect(manager.update).toHaveBeenCalledWith(
        Document,
        'doc-1',
        expect.objectContaining({ departamentoId: 'dept-9', serieId: 'serie-9' }),
      );
      expect(result).toEqual(updated);
    });

    it('throws BadRequest when dossieId is set on a document without série nor departamento', async () => {
      const current = makeDocument({ departamentoId: null, serieId: null });
      documentRepository.findById.mockResolvedValue(current);

      await expect(
        service.update('doc-1', { dossieId: 'dossie-1' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(
        new BadRequestException(
          'Classifique o documento em uma série antes de vinculá-lo a um dossiê',
        ),
      );
      expect(dossieRepo.findOne).not.toHaveBeenCalled();
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('updates the document when validation passes', async () => {
      const current = makeDocument();
      const updated = makeDocument({ nome: 'Novo nome' });
      documentRepository.findById.mockResolvedValue(current);
      manager.findOneOrFail.mockResolvedValue(updated);

      const result = await service.update(
        'doc-1',
        { nome: 'Novo nome' },
        makeJwtPayload({ role: ROLE.ADMIN }),
      );

      expect(result).toEqual(updated);
      expect(documentSeriesRepo.findOne).not.toHaveBeenCalled();
      expect(dossieRepo.findOne).not.toHaveBeenCalled();
      expect(applyConfidentiality.execute).not.toHaveBeenCalled();
      expect(manager.update).toHaveBeenCalledWith(
        Document,
        'doc-1',
        expect.objectContaining({ nome: 'Novo nome' }),
      );
    });

    it('allows clearing the dossiê (setting it to null) without FK validation', async () => {
      const current = makeDocument({ dossieId: 'dossie-1' });
      const updated = makeDocument({ dossieId: null });
      documentRepository.findById.mockResolvedValue(current);
      manager.findOneOrFail.mockResolvedValue(updated);

      const result = await service.update(
        'doc-1',
        { dossieId: null },
        makeJwtPayload({ role: ROLE.ADMIN }),
      );

      expect(result).toEqual(updated);
      expect(dossieRepo.findOne).not.toHaveBeenCalled();
    });

    it('passes destaque and exigeCadastro through to the repository when provided', async () => {
      const current = makeDocument();
      const updated = makeDocument({ destaque: true, exigeCadastro: true });
      documentRepository.findById.mockResolvedValue(current);
      manager.findOneOrFail.mockResolvedValue(updated);

      const result = await service.update(
        'doc-1',
        { destaque: true, exigeCadastro: true },
        makeJwtPayload({ role: ROLE.ADMIN }),
      );

      expect(manager.update).toHaveBeenCalledWith(
        Document,
        'doc-1',
        expect.objectContaining({ destaque: true, exigeCadastro: true }),
      );
      expect(result.destaque).toBe(true);
      expect(result.exigeCadastro).toBe(true);
    });

    it('does not call applyConfidentiality when neither nivelAcesso nor grant fields are in the request', async () => {
      const current = makeDocument();
      documentRepository.findById.mockResolvedValue(current);
      manager.findOneOrFail.mockResolvedValue(current);

      await service.update('doc-1', { nome: 'Novo nome' }, makeJwtPayload({ role: ROLE.ADMIN }));

      expect(applyConfidentiality.execute).not.toHaveBeenCalled();
      expect(manager.update).toHaveBeenCalledWith(
        Document,
        'doc-1',
        expect.not.objectContaining({ nivelAcesso: expect.anything() }),
      );
    });

    it('calls applyConfidentiality with the requested nivelAcesso when it is part of the request', async () => {
      const current = makeDocument({ nivelAcesso: NIVEL_ACESSO.RESTRITO });
      const actingUser = makeJwtPayload({ role: ROLE.ADMIN });
      documentRepository.findById.mockResolvedValue(current);
      applyConfidentiality.execute.mockResolvedValue({
        nivelAcesso: NIVEL_ACESSO.PUBLICO,
      });
      manager.findOneOrFail.mockResolvedValue(
        makeDocument({ nivelAcesso: NIVEL_ACESSO.PUBLICO }),
      );

      const result = await service.update(
        'doc-1',
        { nivelAcesso: NIVEL_ACESSO.PUBLICO },
        actingUser,
      );

      expect(applyConfidentiality.execute).toHaveBeenCalledWith(
        {
          documentId: 'doc-1',
          requestedNivelAcesso: NIVEL_ACESSO.PUBLICO,
          requestedAccessDepartamentoIds: undefined,
          requestedAccessUserIds: undefined,
          actingUser,
        },
        manager,
      );
      expect(manager.update).toHaveBeenCalledWith(
        Document,
        'doc-1',
        expect.objectContaining({ nivelAcesso: NIVEL_ACESSO.PUBLICO }),
      );
      expect(result.nivelAcesso).toBe(NIVEL_ACESSO.PUBLICO);
    });

    it('falls back to the document current nivelAcesso when only grant fields are requested (does not leave it undefined)', async () => {
      // Regression guard: leaving requestedNivelAcesso undefined here would resolve to
      // RESTRITO inside ApplyDocumentConfidentialityUseCase and silently wipe an existing
      // SIGILOSO document's grants instead of just updating the access-user list.
      const current = makeDocument({ nivelAcesso: NIVEL_ACESSO.SIGILOSO });
      const actingUser = makeJwtPayload({ role: ROLE.ADMIN });
      documentRepository.findById.mockResolvedValue(current);
      applyConfidentiality.execute.mockResolvedValue({
        nivelAcesso: NIVEL_ACESSO.SIGILOSO,
      });
      manager.findOneOrFail.mockResolvedValue(current);

      await service.update('doc-1', { accessUserIds: ['user-9'] }, actingUser);

      expect(applyConfidentiality.execute).toHaveBeenCalledWith(
        {
          documentId: 'doc-1',
          requestedNivelAcesso: NIVEL_ACESSO.SIGILOSO,
          requestedAccessDepartamentoIds: undefined,
          requestedAccessUserIds: ['user-9'],
          actingUser,
        },
        manager,
      );
    });

    it('propagates ForbiddenException from applyConfidentiality without persisting anything', async () => {
      const current = makeDocument();
      documentRepository.findById.mockResolvedValue(current);
      applyConfidentiality.execute.mockRejectedValue(new Error('denied'));

      await expect(
        service.update(
          'doc-1',
          { nivelAcesso: NIVEL_ACESSO.SIGILOSO },
          makeJwtPayload({ role: ROLE.ADMIN }),
        ),
      ).rejects.toThrow('denied');
      expect(manager.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deletes the DB row then calls storage delete', async () => {
      const document = makeDocument();
      documentRepository.findById.mockResolvedValue(document);
      documentRepository.delete.mockResolvedValue(undefined);
      storageService.delete.mockResolvedValue(undefined);

      await service.remove('doc-1');

      expect(documentRepository.delete).toHaveBeenCalledWith('doc-1');
      expect(storageService.delete).toHaveBeenCalledWith('drive-file-id');
    });

    it('swallows a storage-delete error without throwing', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      documentRepository.delete.mockResolvedValue(undefined);
      storageService.delete.mockRejectedValue(new Error('Drive is down'));

      await expect(service.remove('doc-1')).resolves.toBeUndefined();
    });

    it('throws NotFoundException when the document does not exist', async () => {
      documentRepository.findById.mockResolvedValue(null);

      await expect(service.remove('missing')).rejects.toThrow(NotFoundException);
      expect(documentRepository.delete).not.toHaveBeenCalled();
    });
  });

  describe('transferir', () => {
    it('moves the document from CORRENTE to INTERMEDIARIO', async () => {
      const document = makeDocument({ fase: DOCUMENT_FASE.CORRENTE });
      const transferred = makeDocument({
        fase: DOCUMENT_FASE.INTERMEDIARIO,
        faseIntermediarioDesde: '2026-07-06',
      });
      documentRepository.findById.mockResolvedValue(document);
      documentRepository.update.mockResolvedValue(transferred);

      const result = await service.transferir('doc-1');

      expect(documentRepository.update).toHaveBeenCalledWith(
        'doc-1',
        expect.objectContaining({ fase: DOCUMENT_FASE.INTERMEDIARIO }),
      );
      expect(result).toEqual(transferred);
    });

    it('throws ConflictException when the document is already INTERMEDIARIO', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ fase: DOCUMENT_FASE.INTERMEDIARIO }),
      );

      await expect(service.transferir('doc-1')).rejects.toThrow(
        new ConflictException('Documento não está na fase corrente'),
      );
      expect(documentRepository.update).not.toHaveBeenCalled();
    });

    it('throws ConflictException when the document has no série', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ fase: DOCUMENT_FASE.CORRENTE, serieId: null, serie: null }),
      );

      await expect(service.transferir('doc-1')).rejects.toThrow(
        new ConflictException('Documento sem série não pode ser transferido de fase'),
      );
      expect(documentRepository.update).not.toHaveBeenCalled();
    });
  });

  describe('getDownload', () => {
    it('returns the document and its file stream for an ADMIN', async () => {
      const document = makeDocument();
      const stream = {} as NodeJS.ReadableStream;
      documentRepository.findById.mockResolvedValue(document);
      storageService.getStream.mockResolvedValue(stream);

      const result = await service.getDownload('doc-1', makeJwtPayload({ role: ROLE.ADMIN }));

      expect(storageService.getStream).toHaveBeenCalledWith('drive-file-id');
      expect(result).toEqual({ document, stream });
    });

    it('returns the stream for a VIEWER of the same departamento', async () => {
      const document = makeDocument({ departamentoId: 'dept-1' });
      const stream = {} as NodeJS.ReadableStream;
      documentRepository.findById.mockResolvedValue(document);
      storageService.getStream.mockResolvedValue(stream);
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);

      const result = await service.getDownload(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result).toEqual({ document, stream });
    });

    it('throws NotFoundException and never streams when a VIEWER is outside the departamento and has no grant', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument({ departamentoId: 'dept-2' }));
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessDepartmentRepo.exists.mockResolvedValue(false);

      await expect(
        service.getDownload('doc-1', makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER })),
      ).rejects.toThrow(new NotFoundException('Documento não encontrado'));
      expect(storageService.getStream).not.toHaveBeenCalled();
    });

    it('streams a RESTRITO document for a VIEWER outside their departamento when granted via document_access_departments', async () => {
      const document = makeDocument({ departamentoId: 'dept-2' });
      const stream = {} as NodeJS.ReadableStream;
      documentRepository.findById.mockResolvedValue(document);
      storageService.getStream.mockResolvedValue(stream);
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessDepartmentRepo.exists.mockResolvedValue(true);

      const result = await service.getDownload(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result).toEqual({ document, stream });
    });

    it('streams a PUBLICO document for any authenticated VIEWER, even with zero departamentos', async () => {
      const document = makeDocument({
        departamentoId: 'dept-2',
        nivelAcesso: NIVEL_ACESSO.PUBLICO,
      });
      const stream = {} as NodeJS.ReadableStream;
      documentRepository.findById.mockResolvedValue(document);
      storageService.getStream.mockResolvedValue(stream);
      userDepartmentsService.findByUserId.mockResolvedValue([]);

      const result = await service.getDownload(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result).toEqual({ document, stream });
    });

    it('streams a SIGILOSO document for a VIEWER with a document_access_users grant', async () => {
      const document = makeDocument({
        departamentoId: 'dept-2',
        nivelAcesso: NIVEL_ACESSO.SIGILOSO,
      });
      const stream = {} as NodeJS.ReadableStream;
      documentRepository.findById.mockResolvedValue(document);
      storageService.getStream.mockResolvedValue(stream);
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessUserRepo.exists.mockResolvedValue(true);

      const result = await service.getDownload(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result).toEqual({ document, stream });
    });

    it('throws NotFoundException and never streams a SIGILOSO document without a document_access_users grant', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({
          departamentoId: 'dept-2',
          nivelAcesso: NIVEL_ACESSO.SIGILOSO,
        }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessUserRepo.exists.mockResolvedValue(false);

      await expect(
        service.getDownload('doc-1', makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER })),
      ).rejects.toThrow(new NotFoundException('Documento não encontrado'));
      expect(storageService.getStream).not.toHaveBeenCalled();
    });
  });

  describe('toResponseDto', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('marks elegivelTransferencia true once "now" reaches vencimentoCorrente', () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-01T00:00:00.000Z'));
      const document = makeDocument({
        fase: DOCUMENT_FASE.CORRENTE,
        faseCorrenteDesde: '2026-01-01',
        faseIntermediarioDesde: null,
        serie: makeSerie({ prazoCorrenteMeses: 6, prazoIntermediarioMeses: 12 }),
      });

      const dto = service.toResponseDto(document);

      expect(dto.vencimentoCorrente).toBe('2026-07-01');
      expect(dto.vencimentoIntermediario).toBeNull();
      expect(dto.elegivelTransferencia).toBe(true);
    });

    it('marks elegivelTransferencia false while "now" is before vencimentoCorrente', () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-03-01T00:00:00.000Z'));
      const document = makeDocument({
        fase: DOCUMENT_FASE.CORRENTE,
        faseCorrenteDesde: '2026-01-01',
        faseIntermediarioDesde: null,
        serie: makeSerie({ prazoCorrenteMeses: 6, prazoIntermediarioMeses: 12 }),
      });

      const dto = service.toResponseDto(document);

      expect(dto.vencimentoCorrente).toBe('2026-07-01');
      expect(dto.elegivelTransferencia).toBe(false);
    });

    it('computes vencimentoIntermediario when faseIntermediarioDesde is set, and is never elegivel once transferred', () => {
      const document = makeDocument({
        fase: DOCUMENT_FASE.INTERMEDIARIO,
        faseCorrenteDesde: '2026-01-01',
        faseIntermediarioDesde: '2026-07-01',
        serie: makeSerie({ prazoCorrenteMeses: 6, prazoIntermediarioMeses: 12 }),
      });

      const dto = service.toResponseDto(document);

      expect(dto.vencimentoCorrente).toBe('2026-07-01');
      expect(dto.vencimentoIntermediario).toBe('2027-07-01');
      expect(dto.elegivelTransferencia).toBe(false);
    });

    it('does not throw and normalizes to YYYY-MM-DD when date columns arrive as strings (TypeORM shape)', () => {
      const document = makeDocument({
        validade: '2027-12-31',
        faseCorrenteDesde: '2026-01-01',
        faseIntermediarioDesde: '2026-07-01',
        serie: makeSerie({ prazoCorrenteMeses: 6, prazoIntermediarioMeses: 12 }),
      });

      const dto = service.toResponseDto(document);

      expect(dto.validade).toBe('2027-12-31');
      expect(dto.faseCorrenteDesde).toBe('2026-01-01');
      expect(dto.faseIntermediarioDesde).toBe('2026-07-01');
      expect(dto.vencimentoCorrente).toBe('2026-07-01');
      expect(dto.vencimentoIntermediario).toBe('2027-07-01');
    });

    it('returns null vencimentos and elegivelTransferencia false for an unclassified document', () => {
      const document = makeDocument({ departamentoId: null, serieId: null, serie: null });

      const dto = service.toResponseDto(document);

      expect(dto.vencimentoCorrente).toBeNull();
      expect(dto.vencimentoIntermediario).toBeNull();
      expect(dto.elegivelTransferencia).toBe(false);
    });

    it('still throws when serieId is set but the serie relation was not loaded', () => {
      const document = makeDocument({ serieId: 'serie-1', serie: null });

      expect(() => service.toResponseDto(document)).toThrow(
        `Documento ${document.id} carregado sem a série associada (serieId=${document.serieId})`,
      );
    });

    it('never includes arquivoChave in the response', () => {
      const dto = service.toResponseDto(makeDocument());

      expect(dto).not.toHaveProperty('arquivoChave');
    });

    it('includes destaque and exigeCadastro when set on the document', () => {
      const document = makeDocument({ destaque: true, exigeCadastro: true });

      const dto = service.toResponseDto(document);

      expect(dto.destaque).toBe(true);
      expect(dto.exigeCadastro).toBe(true);
    });

    it('defaults destaque and exigeCadastro to false when not set on the document', () => {
      const dto = service.toResponseDto(makeDocument());

      expect(dto.destaque).toBe(false);
      expect(dto.exigeCadastro).toBe(false);
    });

    it('defaults acessoDepartamentoIds and acessoUsuarioIds to [] when no grants argument is passed', () => {
      const dto = service.toResponseDto(makeDocument());

      expect(dto.acessoDepartamentoIds).toEqual([]);
      expect(dto.acessoUsuarioIds).toEqual([]);
    });

    it('passes the provided grants through when a second argument is given', () => {
      const dto = service.toResponseDto(makeDocument(), {
        acessoDepartamentoIds: ['dept-1', 'dept-2'],
        acessoUsuarioIds: ['user-9'],
      });

      expect(dto.acessoDepartamentoIds).toEqual(['dept-1', 'dept-2']);
      expect(dto.acessoUsuarioIds).toEqual(['user-9']);
    });
  });

  describe('getAccessGrants', () => {
    it('maps document_access_departments and document_access_users rows to id arrays', async () => {
      documentAccessDepartmentRepo.find.mockResolvedValue([
        { departamentoId: 'dept-1' },
        { departamentoId: 'dept-2' },
      ] as DocumentAccessDepartment[]);
      documentAccessUserRepo.find.mockResolvedValue([
        { usuarioId: 'user-9' },
      ] as DocumentAccessUser[]);

      const result = await service.getAccessGrants('doc-1');

      expect(documentAccessDepartmentRepo.find).toHaveBeenCalledWith({
        where: { documentId: 'doc-1' },
      });
      expect(documentAccessUserRepo.find).toHaveBeenCalledWith({
        where: { documentId: 'doc-1' },
      });
      expect(result).toEqual({
        acessoDepartamentoIds: ['dept-1', 'dept-2'],
        acessoUsuarioIds: ['user-9'],
      });
    });

    it('returns empty arrays when the document has no grants', async () => {
      documentAccessDepartmentRepo.find.mockResolvedValue([]);
      documentAccessUserRepo.find.mockResolvedValue([]);

      const result = await service.getAccessGrants('doc-1');

      expect(result).toEqual({ acessoDepartamentoIds: [], acessoUsuarioIds: [] });
    });
  });
});
