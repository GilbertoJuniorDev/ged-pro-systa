import { Test, type TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import {
  NIVEL_ACESSO,
  DOCUMENT_FASE,
  DOSSIE_STATUS,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Dossie,
  EVENTO_INICIO,
  ORIGEM_DOCUMENTO,
  ROLE,
  UNIDADE_PRAZO,
} from '@ged/database';
import type { Temporalidade, UserDepartment } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { STORAGE_SERVICE, type IStorageService } from '../storage/interfaces/storage.interface';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { ClassesService } from '../classes/classes.service';
import { DocumentsService } from './documents.service';
import { DOCUMENT_REPOSITORY } from './interfaces/document-repository.interface';
import type { IDocumentRepository } from './interfaces/document-repository.interface';
import { UploadDocumentUseCase } from './use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from './use-cases/apply-document-confidentiality.use-case';
import { ModoUsoService } from '../modo-uso/modo-uso.service';
import { USER_PERMISSIONS_SERVICE } from '../../common/guards/permissions.guard';
import { acessoDoToken, contaDoTokenEm } from '../../../test/fakes/acesso.fakes';

const makeJwtPayload = (overrides: Partial<JwtPayload> = {}): JwtPayload => ({
  sub: 'user-1',
  email: 'user@ged.local',
  role: ROLE.ADMIN,
  ...overrides,
});

const makeUserDepartment = (departamentoId: string): UserDepartment =>
  ({ departamentoId }) as UserDepartment;

// Um adicional e uma liberação individual, como vêm do banco.
const adicional = (departamentoId: string): DocumentAccessDepartment =>
  ({ documentId: 'doc-1', departamentoId }) as DocumentAccessDepartment;
const liberacao = (usuarioId: string): DocumentAccessUser =>
  ({ documentId: 'doc-1', usuarioId }) as DocumentAccessUser;

// Versão da Temporalidade fixada no Documento (6 + 12 meses contados da data do documento).
const makeTemporalidade = (overrides: Partial<Temporalidade> = {}): Temporalidade =>
  ({
    id: 'temporalidade-1',
    classeId: 'classe-1',
    versao: 1,
    prazoCorrente: 6,
    prazoIntermediario: 12,
    unidade: UNIDADE_PRAZO.MESES,
    eventoInicio: EVENTO_INICIO.DATA_DOCUMENTO,
    ...overrides,
  }) as Temporalidade;

const makeDossieComClasse = (): Dossie =>
  ({
    id: 'dossie-1',
    classeId: 'classe-2',
    classe: { id: 'classe-2', codigo: '020', nome: 'Processos' },
  }) as Dossie;

// `validade`, `dataDocumento` and `faseDesde` are Postgres `date`
// columns: TypeORM/pg returns them as 'YYYY-MM-DD' strings, not Date objects (unlike the
// `timestamp` columns createdAt/updatedAt). Fixtures mirror that real shape so the
// toResponseDto tests exercise what actually flows through in production.
type DocumentOverrides = Partial<
  Omit<Document, 'faseDesde' | 'validade' | 'dataDocumento'>
> & {
  faseDesde?: string;
  dataDocumento?: string;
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
    classeId: 'classe-1',
    temporalidadeId: 'temporalidade-1',
    dossieId: null,
    fase: DOCUMENT_FASE.CORRENTE,
    faseDesde: '2026-01-01',
    numeroProtocolo: '2026/000001',
    hashSha256: null,
    dataDocumento: '2026-01-01',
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
    excluidoEm: null,
    motivoExclusao: null,
    excluidoPor: null,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    classe: { id: 'classe-1', codigo: '010.1', nome: 'Contratos' },
    temporalidade: makeTemporalidade(),
    ...overrides,
  }) as unknown as Document;

describe('DocumentsService', () => {
  let service: DocumentsService;
  let documentRepository: jest.Mocked<IDocumentRepository>;
  let storageService: jest.Mocked<IStorageService>;
  let uploadDocumentUseCase: jest.Mocked<Pick<UploadDocumentUseCase, 'execute'>>;
  let classesService: jest.Mocked<
    Pick<ClassesService, 'resolverClassificacao' | 'temporalidadeVigente'>
  >;
  let dossieRepo: jest.Mocked<Repository<Dossie>>;
  let userDepartmentsService: jest.Mocked<Pick<UserDepartmentsService, 'findByUserId'>>;
  let applyConfidentiality: jest.Mocked<Pick<ApplyDocumentConfidentialityUseCase, 'execute'>>;
  let documentAccessDepartmentRepo: jest.Mocked<
    Pick<Repository<DocumentAccessDepartment>, 'find'>
  >;
  let documentAccessUserRepo: jest.Mocked<Pick<Repository<DocumentAccessUser>, 'find'>>;
  let manager: { update: jest.Mock; findOneOrFail: jest.Mock; findOne: jest.Mock };
  let permissionChecker: { hasPermission: jest.Mock };
  let modoUso: { permite: jest.Mock };
  let dataSource: jest.Mocked<Pick<DataSource, 'transaction'>>;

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

    userDepartmentsService = { findByUserId: jest.fn() };

    storageService = {
      save: jest.fn(),
      getStream: jest.fn(),
      delete: jest.fn(),
    };

    uploadDocumentUseCase = { execute: jest.fn() };

    classesService = { resolverClassificacao: jest.fn(), temporalidadeVigente: jest.fn() };
    dossieRepo = { findOne: jest.fn() } as unknown as jest.Mocked<Repository<Dossie>>;

    applyConfidentiality = { execute: jest.fn() };
    documentAccessDepartmentRepo = { find: jest.fn().mockResolvedValue([]) };
    documentAccessUserRepo = { find: jest.fn().mockResolvedValue([]) };
    // Leituras de Dossiê dentro da transação caem no mesmo mock do repositório.
    manager = {
      update: jest.fn(),
      findOneOrFail: jest.fn(),
      findOne: jest.fn((_entity: unknown, options: unknown) => dossieRepo.findOne(options as never)),
    };
    permissionChecker = { hasPermission: jest.fn().mockResolvedValue(false) };
    modoUso = { permite: jest.fn().mockResolvedValue(true) };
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
        { provide: ClassesService, useValue: classesService },
        { provide: getRepositoryToken(Dossie), useValue: dossieRepo },
        {
          provide: getRepositoryToken(DocumentAccessDepartment),
          useValue: documentAccessDepartmentRepo,
        },
        { provide: getRepositoryToken(DocumentAccessUser), useValue: documentAccessUserRepo },
        { provide: UserDepartmentsService, useValue: userDepartmentsService },
        contaDoTokenEm(async (sub) => {
          const vinculos: UserDepartment[] | undefined = await userDepartmentsService.findByUserId(sub);
          return (vinculos ?? []).map(({ departamentoId }) => departamentoId);
        }),
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: ApplyDocumentConfidentialityUseCase, useValue: applyConfidentiality },
        { provide: ModoUsoService, useValue: modoUso },
        { provide: USER_PERMISSIONS_SERVICE, useValue: permissionChecker },
      ],
    }).compile();

    service = module.get(DocumentsService);
  });

  describe('findOne', () => {
    it('returns the document when found', async () => {
      const document = makeDocument();
      documentRepository.findById.mockResolvedValue(document);

      const result = await service.findOne('doc-1', makeJwtPayload());

      expect(result).toEqual(document);
    });

    it('throws NotFoundException when the document does not exist', async () => {
      documentRepository.findById.mockResolvedValue(null);

      await expect(service.findOne('missing', makeJwtPayload())).rejects.toThrow(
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
    });

    it('throws NotFoundException when a VIEWER accesses a RESTRITO document outside their departamentos and without a grant', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument({ departamentoId: 'dept-2' }));
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessDepartmentRepo.find.mockResolvedValue([adicional('dept-9')]);

      await expect(
        service.findOne('doc-1', makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER })),
      ).rejects.toThrow(new NotFoundException('Documento não encontrado'));
    });

    it('returns a RESTRITO document to a VIEWER outside their own departamento when granted via document_access_departments', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument({ departamentoId: 'dept-2' }));
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessDepartmentRepo.find.mockResolvedValue([adicional('dept-1')]);

      const result = await service.findOne(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result.departamentoId).toBe('dept-2');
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
    });

    it('returns a SIGILOSO document to a VIEWER with a matching document_access_users grant', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({
          departamentoId: 'dept-2',
          nivelAcesso: NIVEL_ACESSO.SIGILOSO,
        }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessUserRepo.find.mockResolvedValue([liberacao('viewer-1')]);

      const result = await service.findOne(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result.nivelAcesso).toBe(NIVEL_ACESSO.SIGILOSO);
    });

    it('throws NotFoundException when a VIEWER lacks a document_access_users grant for a SIGILOSO document', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({
          departamentoId: 'dept-2',
          nivelAcesso: NIVEL_ACESSO.SIGILOSO,
        }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessUserRepo.find.mockResolvedValue([liberacao('viewer-9')]);

      await expect(
        service.findOne('doc-1', makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER })),
      ).rejects.toThrow(new NotFoundException('Documento não encontrado'));
    });

    it('grants access to a RESTRITO document with no departamento when criadoPor matches the scope user', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ departamentoId: null, classeId: null, temporalidadeId: null, criadoPor: 'viewer-1' }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([]);

      const result = await service.findOne(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result.departamentoId).toBeNull();
    });

    it('denies access to a RESTRITO document with no departamento when criadoPor is a different user', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ departamentoId: null, classeId: null, temporalidadeId: null, criadoPor: 'other-user' }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([]);
      documentAccessDepartmentRepo.find.mockResolvedValue([adicional('dept-9')]);

      await expect(
        service.findOne('doc-1', makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER })),
      ).rejects.toThrow(new NotFoundException('Documento não encontrado'));
    });
  });

  describe('findAll', () => {
    const emptyPage = { data: [], total: 0, page: 1, limit: 20 };

    it('should refuse the Fase filter with 400 in modo RED', async () => {
      modoUso.permite.mockResolvedValue(false);

      await expect(
        service.findAll({ fase: DOCUMENT_FASE.CORRENTE }, makeJwtPayload()),
      ).rejects.toThrow(new BadRequestException('O filtro por Fase existe apenas no modo GED'));
      await expect(service.findAll({ aptoTransferencia: true }, makeJwtPayload())).rejects.toThrow(
        new BadRequestException('O filtro de aptos para transferência existe apenas no modo GED'),
      );
      expect(documentRepository.findAll).not.toHaveBeenCalled();
    });

    it('should accept the Fase filter in modo GED', async () => {
      documentRepository.findAll.mockResolvedValue(emptyPage);

      await service.findAll({ fase: DOCUMENT_FASE.CORRENTE }, makeJwtPayload());

      expect(documentRepository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ fase: DOCUMENT_FASE.CORRENTE }),
      );
    });

    it('asks the repository only for what an ADMIN sees', async () => {
      documentRepository.findAll.mockResolvedValue(emptyPage);

      await service.findAll({}, makeJwtPayload({ role: ROLE.ADMIN }));

      expect(userDepartmentsService.findByUserId).not.toHaveBeenCalled();
      expect(documentRepository.findAll).toHaveBeenCalledWith({
        acesso: acessoDoToken(makeJwtPayload({ role: ROLE.ADMIN })),
      });
    });

    it('asks the repository only for what a VIEWER sees through their departamentos', async () => {
      documentRepository.findAll.mockResolvedValue(emptyPage);
      userDepartmentsService.findByUserId.mockResolvedValue([
        makeUserDepartment('dept-1'),
        makeUserDepartment('dept-3'),
      ]);

      await service.findAll({}, makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }));

      expect(documentRepository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({
          acesso: acessoDoToken(makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }), ['dept-1', 'dept-3']),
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
          acesso: acessoDoToken(makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER })),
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
      uploadDocumentUseCase.execute.mockResolvedValue({ document: created, jaRegistrado: false });
      const dto = {
        nome: 'Contrato',
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        departamentoId: 'dept-1',
        classeId: 'classe-1',
        origem: ORIGEM_DOCUMENTO.NATO_DIGITAL,
        tipoDocumentalId: 'tipo-1',
        actingUser: makeJwtPayload(),
      };
      const file = { originalname: 'x.pdf' } as Express.Multer.File;

      const { document: result } = await service.upload(dto, file);

      expect(uploadDocumentUseCase.execute).toHaveBeenCalledWith(dto, file);
      expect(result).toEqual(created);
    });

    it('forwards destaque and exigeCadastro to the use case when provided', async () => {
      const created = makeDocument({ destaque: true, exigeCadastro: true });
      uploadDocumentUseCase.execute.mockResolvedValue({ document: created, jaRegistrado: false });
      const dto = {
        nome: 'Contrato',
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        departamentoId: 'dept-1',
        classeId: 'classe-1',
        destaque: true,
        exigeCadastro: true,
        origem: ORIGEM_DOCUMENTO.NATO_DIGITAL,
        tipoDocumentalId: 'tipo-1',
        actingUser: makeJwtPayload(),
      };
      const file = { originalname: 'x.pdf' } as Express.Multer.File;

      const { document: result } = await service.upload(dto, file);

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
        classeId: 'classe-1',
        origem: ORIGEM_DOCUMENTO.NATO_DIGITAL,
        tipoDocumentalId: 'tipo-1',
        actingUser: makeJwtPayload({ role: ROLE.VIEWER }),
      };
      const file = { originalname: 'x.pdf' } as Express.Multer.File;

      await expect(service.upload(dto, file)).rejects.toThrow(ForbiddenException);
      expect(uploadDocumentUseCase.execute).not.toHaveBeenCalled();
    });

    it('allows a non-privileged user to upload to a department within their scope', async () => {
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      const created = makeDocument();
      uploadDocumentUseCase.execute.mockResolvedValue({ document: created, jaRegistrado: false });
      const dto = {
        nome: 'Contrato',
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        departamentoId: 'dept-1',
        classeId: 'classe-1',
        origem: ORIGEM_DOCUMENTO.NATO_DIGITAL,
        tipoDocumentalId: 'tipo-1',
        actingUser: makeJwtPayload({ role: ROLE.VIEWER }),
      };
      const file = { originalname: 'x.pdf' } as Express.Multer.File;

      const { document: result } = await service.upload(dto, file);

      expect(uploadDocumentUseCase.execute).toHaveBeenCalledWith(dto, file);
      expect(result).toEqual(created);
    });

    it('does not throw Forbidden when departamentoId is omitted (upload só repositório) for a non-privileged user', async () => {
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-2')]);
      const created = makeDocument({ departamentoId: null, classeId: null, temporalidadeId: null });
      uploadDocumentUseCase.execute.mockResolvedValue({ document: created, jaRegistrado: false });
      const dto = {
        origem: ORIGEM_DOCUMENTO.NATO_DIGITAL,
        tipoDocumentalId: 'tipo-1',
        actingUser: makeJwtPayload({ role: ROLE.VIEWER }),
      };
      const file = { originalname: 'x.pdf' } as Express.Multer.File;

      const { document: result } = await service.upload(dto, file);

      expect(uploadDocumentUseCase.execute).toHaveBeenCalledWith(dto, file);
      expect(result).toEqual(created);
    });
  });

  describe('update', () => {
    it('should store the very day informed as validade, whatever the process time zone', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      manager.findOneOrFail.mockResolvedValue(makeDocument());

      await service.update('doc-1', { validade: '2030-01-01' }, makeJwtPayload({ role: ROLE.ADMIN }));

      expect(manager.update).toHaveBeenCalledWith(Document, 'doc-1', {
        validade: new Date(2030, 0, 1),
      });
    });

    it('should leave the saved validade alone when other fields change', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ validade: '2030-01-01' }),
      );
      manager.findOneOrFail.mockResolvedValue(makeDocument());

      await service.update('doc-1', { nome: 'Outro nome' }, makeJwtPayload({ role: ROLE.ADMIN }));

      expect(manager.update).toHaveBeenCalledWith(Document, 'doc-1', { nome: 'Outro nome' });
    });

    it('should refuse with 403 when a user without DOCUMENTS_CLASSIFY sets the Classe', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      classesService.resolverClassificacao.mockResolvedValue({
        classeId: 'classe-2',
        temporalidadeId: 'temporalidade-2',
      });

      await expect(
        service.update('doc-1', { classeId: 'classe-2' }, makeJwtPayload({ role: ROLE.VIEWER })),
      ).rejects.toThrow(new ForbiddenException('Você não tem permissão para classificar documentos'));
      expect(permissionChecker.hasPermission).toHaveBeenCalledWith('user-1', 'DOCUMENTS_CLASSIFY');
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('should reclassify when the user holds DOCUMENTS_CLASSIFY', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      permissionChecker.hasPermission.mockResolvedValue(true);
      classesService.resolverClassificacao.mockResolvedValue({
        classeId: 'classe-2',
        temporalidadeId: 'temporalidade-2',
      });
      manager.findOneOrFail.mockResolvedValue(makeDocument({ classeId: 'classe-2' }));

      await service.update('doc-1', { classeId: 'classe-2' }, makeJwtPayload({ role: ROLE.VIEWER }));

      expect(manager.update).toHaveBeenCalledWith(
        Document,
        'doc-1',
        expect.objectContaining({ classeId: 'classe-2' }),
      );
    });

    it('should refuse with 403 when a user without DOCUMENTS_CLASSIFY moves the document into a Dossiê of another Classe', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      dossieRepo.findOne.mockResolvedValue({
        id: 'dossie-1',
        departamentoId: 'dept-1',
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        status: DOSSIE_STATUS.ABERTO,
        classeId: 'classe-2',
        temporalidadeId: 'temporalidade-2',
      } as Dossie);

      await expect(
        service.update('doc-1', { dossieId: 'dossie-1' }, makeJwtPayload({ role: ROLE.VIEWER })),
      ).rejects.toThrow(new ForbiddenException('Você não tem permissão para classificar documentos'));
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('should refuse with 403 when a user without DOCUMENTS_CLASSIFY takes the document out of its Dossiê', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ dossieId: 'dossie-1', classeId: null, dossie: makeDossieComClasse() }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);

      await expect(
        service.update('doc-1', { dossieId: null }, makeJwtPayload({ role: ROLE.VIEWER })),
      ).rejects.toThrow(new ForbiddenException('Você não tem permissão para classificar documentos'));
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('should let a user without DOCUMENTS_CLASSIFY move the document into a Dossiê of the same Classe and version', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      dossieRepo.findOne.mockResolvedValue({
        id: 'dossie-1',
        departamentoId: 'dept-1',
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        status: DOSSIE_STATUS.ABERTO,
        classeId: 'classe-1',
        temporalidadeId: 'temporalidade-1',
      } as Dossie);
      manager.findOneOrFail.mockResolvedValue(makeDocument({ dossieId: 'dossie-1' }));

      await service.update('doc-1', { dossieId: 'dossie-1' }, makeJwtPayload({ role: ROLE.VIEWER }));

      expect(permissionChecker.hasPermission).not.toHaveBeenCalled();
      expect(manager.update).toHaveBeenCalled();
    });

    it('should not ask for DOCUMENTS_CLASSIFY when the Classe sent is the current one', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      manager.findOneOrFail.mockResolvedValue(makeDocument());

      await service.update(
        'doc-1',
        { classeId: 'classe-1', nome: 'Outro' },
        makeJwtPayload({ role: ROLE.VIEWER }),
      );

      expect(permissionChecker.hasPermission).not.toHaveBeenCalled();
    });

    it('should refuse with 409 when moving the document into an encerrado Dossiê', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      dossieRepo.findOne.mockResolvedValue({
        id: 'dossie-1',
        departamentoId: 'dept-1',
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        status: DOSSIE_STATUS.ENCERRADO,
      } as Dossie);

      await expect(
        service.update('doc-1', { dossieId: 'dossie-1' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(
        new ConflictException('Dossiê encerrado não recebe documentos: reabra o Dossiê antes'),
      );
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('should check the Dossiê level inside the write transaction', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument({ dossieId: 'dossie-1' }));
      const dossie = { id: 'dossie-1', departamentoId: 'dept-1', nivelAcesso: NIVEL_ACESSO.RESTRITO };
      // Fora da transação o Dossiê ainda estaria Restrito; dentro dela já subiu para Sigiloso.
      dossieRepo.findOne.mockResolvedValue(dossie as Dossie);
      manager.findOne.mockResolvedValue({ ...dossie, nivelAcesso: NIVEL_ACESSO.SIGILOSO });

      await expect(
        service.update(
          'doc-1',
          { nivelAcesso: NIVEL_ACESSO.RESTRITO },
          makeJwtPayload({ role: ROLE.ADMIN }),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the document does not exist', async () => {
      documentRepository.findById.mockResolvedValue(null);

      await expect(
        service.update('missing', { nome: 'Novo nome' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(NotFoundException);
    });

    it('propagates the classification error when the Classe is not classificável', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      classesService.resolverClassificacao.mockRejectedValue(
        new BadRequestException('Só Classe folha recebe Dossiês e Documentos'),
      );

      await expect(
        service.update('doc-1', { classeId: 'classe-2' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(new BadRequestException('Só Classe folha recebe Dossiês e Documentos'));
      expect(classesService.resolverClassificacao).toHaveBeenCalledWith('classe-2', 'dept-1');
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('fixes the vigente Temporalidade when reclassifying a documento avulso', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      classesService.resolverClassificacao.mockResolvedValue({
        classeId: 'classe-2',
        temporalidadeId: 'temporalidade-2-v3',
      });
      manager.findOneOrFail.mockResolvedValue(makeDocument({ classeId: 'classe-2' }));

      await service.update('doc-1', { classeId: 'classe-2' }, makeJwtPayload({ role: ROLE.ADMIN }));

      expect(manager.update).toHaveBeenCalledWith(
        Document,
        'doc-1',
        expect.objectContaining({ classeId: 'classe-2', temporalidadeId: 'temporalidade-2-v3' }),
      );
    });

    it('rejects a Classe própria for a document inside a Dossiê (vale a Classe do Dossiê)', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument({ dossieId: 'dossie-1' }));

      await expect(
        service.update('doc-1', { classeId: 'classe-2' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(
        new BadRequestException('Documento em Dossiê usa a Classe do Dossiê'),
      );
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('requires a departamento to classify a document that has none', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ departamentoId: null, classeId: null, temporalidadeId: null }),
      );

      await expect(
        service.update('doc-1', { classeId: 'classe-2' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(new BadRequestException('Informe o departamento ao classificar o documento'));
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('does not let the departamento of a document be changed', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument({ departamentoId: 'dept-1' }));

      await expect(
        service.update('doc-1', { departamentoId: 'dept-2' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(
        new BadRequestException('O departamento do documento não pode ser alterado'),
      );
    });

    it('forbids a non-privileged user from adopting a departamento outside their scope', async () => {
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentRepository.findById.mockResolvedValue(
        makeDocument({ departamentoId: null, classeId: null, temporalidadeId: null, criadoPor: 'user-1' }),
      );

      await expect(
        service.update(
          'doc-1',
          { departamentoId: 'dept-9', classeId: 'classe-9' },
          makeJwtPayload({ role: ROLE.VIEWER }),
        ),
      ).rejects.toThrow(ForbiddenException);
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

    it('adopts the informed departamento and fixes the Temporalidade when classifying a document with departamentoId null', async () => {
      const current = makeDocument({ departamentoId: null, classeId: null, temporalidadeId: null });
      const updated = makeDocument({ departamentoId: 'dept-9', classeId: 'classe-9' });
      documentRepository.findById.mockResolvedValue(current);
      classesService.resolverClassificacao.mockResolvedValue({
        classeId: 'classe-9',
        temporalidadeId: 'temporalidade-9',
      });
      manager.findOneOrFail.mockResolvedValue(updated);

      const result = await service.update(
        'doc-1',
        { departamentoId: 'dept-9', classeId: 'classe-9' },
        makeJwtPayload({ role: ROLE.ADMIN }),
      );

      expect(classesService.resolverClassificacao).toHaveBeenCalledWith('classe-9', 'dept-9');
      expect(manager.update).toHaveBeenCalledWith(
        Document,
        'doc-1',
        expect.objectContaining({
          departamentoId: 'dept-9',
          classeId: 'classe-9',
          temporalidadeId: 'temporalidade-9',
        }),
      );
      expect(result).toEqual(updated);
    });

    it('throws BadRequest when dossieId is set on a document without departamento', async () => {
      const current = makeDocument({ departamentoId: null, classeId: null, temporalidadeId: null });
      documentRepository.findById.mockResolvedValue(current);

      await expect(
        service.update('doc-1', { dossieId: 'dossie-1' }, makeJwtPayload({ role: ROLE.ADMIN })),
      ).rejects.toThrow(
        new BadRequestException(
          'Informe o departamento do documento antes de vinculá-lo a um dossiê',
        ),
      );
      expect(dossieRepo.findOne).not.toHaveBeenCalled();
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('drops the Classe própria and fixes the Temporalidade of the Dossiê when the document joins a Dossiê', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      dossieRepo.findOne.mockResolvedValue({
        id: 'dossie-1',
        departamentoId: 'dept-1',
        classeId: 'classe-7',
        temporalidadeId: null,
      } as Dossie);
      classesService.temporalidadeVigente.mockResolvedValue('temporalidade-7-v2');
      manager.findOneOrFail.mockResolvedValue(makeDocument({ dossieId: 'dossie-1' }));

      await service.update('doc-1', { dossieId: 'dossie-1' }, makeJwtPayload({ role: ROLE.ADMIN }));

      expect(classesService.temporalidadeVigente).toHaveBeenCalledWith('classe-7');
      expect(manager.update).toHaveBeenCalledWith(
        Document,
        'doc-1',
        expect.objectContaining({
          dossieId: 'dossie-1',
          classeId: null,
          temporalidadeId: 'temporalidade-7-v2',
        }),
      );
    });

    it('keeps the Temporalidade already fixed on the Dossiê when the document joins it', async () => {
      documentRepository.findById.mockResolvedValue(makeDocument());
      dossieRepo.findOne.mockResolvedValue({
        id: 'dossie-1',
        departamentoId: 'dept-1',
        classeId: 'classe-7',
        temporalidadeId: 'temporalidade-7-v1',
      } as Dossie);
      manager.findOneOrFail.mockResolvedValue(makeDocument({ dossieId: 'dossie-1' }));

      await service.update('doc-1', { dossieId: 'dossie-1' }, makeJwtPayload({ role: ROLE.ADMIN }));

      expect(classesService.temporalidadeVigente).not.toHaveBeenCalled();
      expect(manager.update).toHaveBeenCalledWith(
        Document,
        'doc-1',
        expect.objectContaining({ classeId: null, temporalidadeId: 'temporalidade-7-v1' }),
      );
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
      expect(classesService.resolverClassificacao).not.toHaveBeenCalled();
      expect(dossieRepo.findOne).not.toHaveBeenCalled();
      expect(applyConfidentiality.execute).not.toHaveBeenCalled();
      expect(manager.update).toHaveBeenCalledWith(
        Document,
        'doc-1',
        expect.objectContaining({ nome: 'Novo nome' }),
      );
    });

    it('allows clearing the dossiê (setting it to null) without FK validation; the document leaves without Classe', async () => {
      const current = makeDocument({ dossieId: 'dossie-1', classeId: null });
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
      expect(manager.update).toHaveBeenCalledWith(
        Document,
        'doc-1',
        expect.objectContaining({ dossieId: null, classeId: null, temporalidadeId: null }),
      );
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
      documentAccessUserRepo.find.mockResolvedValue([liberacao(actingUser.sub)]);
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

  describe('transferir', () => {
    it('moves the document from CORRENTE to INTERMEDIARIA and reports the previous Fase', async () => {
      const document = makeDocument({ fase: DOCUMENT_FASE.CORRENTE });
      const transferred = makeDocument({
        fase: DOCUMENT_FASE.INTERMEDIARIA,
        faseDesde: '2026-07-06',
      });
      documentRepository.findById.mockResolvedValue(document);
      documentRepository.update.mockResolvedValue(transferred);

      const result = await service.transferir('doc-1', makeJwtPayload());

      expect(documentRepository.update).toHaveBeenCalledWith(
        'doc-1',
        expect.objectContaining({ fase: DOCUMENT_FASE.INTERMEDIARIA }),
      );
      expect(result).toEqual({
        document: transferred,
        anterior: { fase: DOCUMENT_FASE.CORRENTE, faseDesde: '2026-01-01' },
      });
    });

    it('throws ConflictException when the document is already INTERMEDIARIA', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ fase: DOCUMENT_FASE.INTERMEDIARIA }),
      );

      await expect(service.transferir('doc-1', makeJwtPayload())).rejects.toThrow(
        new ConflictException('Documento não está na fase corrente'),
      );
      expect(documentRepository.update).not.toHaveBeenCalled();
    });

    it('throws ConflictException when the document has no Temporalidade (na fila)', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ fase: DOCUMENT_FASE.CORRENTE, classeId: null, temporalidadeId: null, temporalidade: null }),
      );

      await expect(service.transferir('doc-1', makeJwtPayload())).rejects.toThrow(
        new ConflictException('Documento sem Classe não pode ser transferido de fase'),
      );
      expect(documentRepository.update).not.toHaveBeenCalled();
    });

    it.each([
      ['transferir', DOCUMENT_FASE.CORRENTE, 'Documento sem Temporalidade não pode ser transferido de fase'],
      ['recolher', DOCUMENT_FASE.INTERMEDIARIA, 'Documento sem Temporalidade não pode ser recolhido'],
    ] as const)('%s blames the Temporalidade, not the Classe, when only the Temporalidade is missing', async (ato, fase, motivo) => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ fase, classeId: 'classe-1', temporalidadeId: null, temporalidade: null }),
      );

      await expect(service[ato]('doc-1', makeJwtPayload())).rejects.toThrow(new ConflictException(motivo));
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
      documentAccessDepartmentRepo.find.mockResolvedValue([adicional('dept-9')]);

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
      documentAccessDepartmentRepo.find.mockResolvedValue([adicional('dept-1')]);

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

    it('streams a SIGILOSO document for a VIEWER with a liberação and "Baixar" in its departamento', async () => {
      const document = makeDocument({
        departamentoId: 'dept-1',
        nivelAcesso: NIVEL_ACESSO.SIGILOSO,
      });
      const stream = {} as NodeJS.ReadableStream;
      documentRepository.findById.mockResolvedValue(document);
      storageService.getStream.mockResolvedValue(stream);
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessUserRepo.find.mockResolvedValue([liberacao('viewer-1')]);

      const result = await service.getDownload(
        'doc-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result).toEqual({ document, stream });
    });

    it('refuses with 403, without streaming, a SIGILOSO document the VIEWER opens but has no "Baixar" for', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({ departamentoId: 'dept-2', nivelAcesso: NIVEL_ACESSO.SIGILOSO }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessUserRepo.find.mockResolvedValue([liberacao('viewer-1')]);

      await expect(
        service.getDownload('doc-1', makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER })),
      ).rejects.toThrow(new ForbiddenException('Você não tem permissão para baixar este documento'));
      expect(storageService.getStream).not.toHaveBeenCalled();
    });

    it('throws NotFoundException and never streams a SIGILOSO document without a document_access_users grant', async () => {
      documentRepository.findById.mockResolvedValue(
        makeDocument({
          departamentoId: 'dept-2',
          nivelAcesso: NIVEL_ACESSO.SIGILOSO,
        }),
      );
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      documentAccessUserRepo.find.mockResolvedValue([liberacao('viewer-9')]);

      await expect(
        service.getDownload('doc-1', makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER })),
      ).rejects.toThrow(new NotFoundException('Documento não encontrado'));
      expect(storageService.getStream).not.toHaveBeenCalled();
    });
  });

  describe('alcanceDe', () => {
    const autor = makeJwtPayload({ sub: 'autor', role: ROLE.VIEWER });

    const alcance = async (overrides: DocumentOverrides, user = autor) => {
      const document = makeDocument(overrides);
      return (await service.alcanceDe([document], user))(document);
    };

    it('should allow altering in the own departamento and, without one, only the author', async () => {
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);

      expect((await alcance({ departamentoId: 'dept-1' })).podeAlterar).toBe(true);
      expect((await alcance({ departamentoId: 'dept-2' })).podeAlterar).toBe(false);
      expect((await alcance({ departamentoId: null, criadoPor: 'autor' })).podeAlterar).toBe(true);
      expect((await alcance({ departamentoId: null, criadoPor: 'outro' })).podeAlterar).toBe(false);
    });

    it('should not allow altering what is only seen: a Público or an adicional of another departamento', async () => {
      userDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);

      expect(await alcance({ departamentoId: 'dept-2', nivelAcesso: NIVEL_ACESSO.PUBLICO })).toEqual({
        ve: true,
        podeAlterar: false,
        acoes: ['BAIXAR'],
      });
      documentAccessDepartmentRepo.find.mockResolvedValue([adicional('dept-1')]);
      expect(await alcance({ departamentoId: 'dept-2' })).toEqual({
        ve: true,
        podeAlterar: false,
        acoes: ['BAIXAR'],
      });
    });

    it.each([ROLE.ADMIN, ROLE.SUPER_ADMIN])('should keep a Sigiloso closed to %s, for reading and altering', async (role) => {
      expect(await alcance({ nivelAcesso: NIVEL_ACESSO.SIGILOSO }, makeJwtPayload({ role }))).toEqual({
        ve: false,
        podeAlterar: false,
        acoes: [],
      });
    });

    it('should read the liberações of the whole page only once', async () => {
      const pagina = [makeDocument(), makeDocument({ id: 'doc-2' })];

      const alcanceDe = await service.alcanceDe(pagina, makeJwtPayload());
      pagina.forEach(alcanceDe);

      expect(documentAccessDepartmentRepo.find).toHaveBeenCalledTimes(1);
      expect(documentAccessUserRepo.find).toHaveBeenCalledTimes(1);
    });
  });

  describe('toResponseDto', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('marks aptoTransferencia true once "now" reaches vencimentoCorrente', () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-01T00:00:00.000Z'));
      const document = makeDocument({
        fase: DOCUMENT_FASE.CORRENTE,
        faseDesde: '2026-01-01',
        dataDocumento: '2026-01-01',
        temporalidade: makeTemporalidade(),
      });

      const dto = service.toResponseDto(document);

      expect(dto.vencimentoCorrente).toBe('2026-07-01');
      expect(dto.vencimentoIntermediario).toBeNull();
      expect(dto.aptoTransferencia).toBe(true);
    });

    it('marks aptoTransferencia false while "now" is before vencimentoCorrente', () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-03-01T00:00:00.000Z'));
      const document = makeDocument({
        fase: DOCUMENT_FASE.CORRENTE,
        faseDesde: '2026-01-01',
        dataDocumento: '2026-01-01',
        temporalidade: makeTemporalidade(),
      });

      const dto = service.toResponseDto(document);

      expect(dto.vencimentoCorrente).toBe('2026-07-01');
      expect(dto.aptoTransferencia).toBe(false);
    });

    it('computes vencimentoIntermediario from faseDesde once INTERMEDIARIA, and is never apto once transferred', () => {
      const document = makeDocument({
        fase: DOCUMENT_FASE.INTERMEDIARIA,
        faseDesde: '2026-07-01',
        dataDocumento: '2026-01-01',
        temporalidade: makeTemporalidade(),
      });

      const dto = service.toResponseDto(document);

      expect(dto.vencimentoCorrente).toBe('2026-07-01');
      expect(dto.vencimentoIntermediario).toBe('2027-07-01');
      expect(dto.aptoTransferencia).toBe(false);
    });

    it('does not throw and normalizes to YYYY-MM-DD when date columns arrive as strings (TypeORM shape)', () => {
      const document = makeDocument({
        validade: '2027-12-31',
        fase: DOCUMENT_FASE.INTERMEDIARIA,
        faseDesde: '2026-07-01',
        dataDocumento: '2025-12-15',
        temporalidade: makeTemporalidade(),
      });

      const dto = service.toResponseDto(document);

      expect(dto.validade).toBe('2027-12-31');
      expect(dto.faseDesde).toBe('2026-07-01');
      expect(dto.dataDocumento).toBe('2025-12-15');
      expect(dto.vencimentoCorrente).toBe('2026-06-15');
      expect(dto.vencimentoIntermediario).toBe('2027-07-01');
    });

    it('returns null vencimentos and aptoTransferencia false for an unclassified document', () => {
      const document = makeDocument({
        departamentoId: null,
        classeId: null,
        temporalidadeId: null,
        temporalidade: null,
      });

      const dto = service.toResponseDto(document);

      expect(dto.vencimentoCorrente).toBeNull();
      expect(dto.vencimentoIntermediario).toBeNull();
      expect(dto.aptoTransferencia).toBe(false);
    });

    it('still throws when temporalidadeId is set but the relation was not loaded', () => {
      const document = makeDocument({ temporalidadeId: 'temporalidade-1', temporalidade: null });

      expect(() => service.toResponseDto(document)).toThrow(
        `Documento ${document.id} carregado sem a Temporalidade aplicada (temporalidadeId=temporalidade-1)`,
      );
    });

    it('computes vencimentos from the versão fixada no Documento, with unidade ANOS', () => {
      jest.useFakeTimers().setSystemTime(new Date('2027-06-01T00:00:00.000Z'));
      const document = makeDocument({
        dataDocumento: '2026-01-01',
        temporalidade: makeTemporalidade({
          id: 'temporalidade-1',
          versao: 1,
          prazoCorrente: 1,
          unidade: UNIDADE_PRAZO.ANOS,
        }),
      });

      const dto = service.toResponseDto(document);

      expect(dto.vencimentoCorrente).toBe('2027-01-01');
      expect(dto.aptoTransferencia).toBe(true);
      expect(dto.temporalidadeId).toBe('temporalidade-1');
      expect(dto.temporalidadeVersao).toBe(1);
    });

    it('does not count prazo while the Dossiê is not encerrado when the evento de início is ENCERRAMENTO_DOSSIE', () => {
      jest.useFakeTimers().setSystemTime(new Date('2040-01-01T00:00:00.000Z'));
      const document = makeDocument({
        dossieId: 'dossie-1',
        dossie: makeDossieComClasse(),
        classeId: null,
        temporalidade: makeTemporalidade({ eventoInicio: EVENTO_INICIO.ENCERRAMENTO_DOSSIE }),
      });

      const dto = service.toResponseDto(document);

      expect(dto.vencimentoCorrente).toBeNull();
      expect(dto.aptoTransferencia).toBe(false);
    });

    it('returns the Classe do Dossiê for a document inside a Dossiê', () => {
      const document = makeDocument({
        dossieId: 'dossie-1',
        dossie: makeDossieComClasse(),
        classeId: null,
        classe: null,
      });

      const dto = service.toResponseDto(document);

      expect(dto.classeId).toBe('classe-2');
      expect(dto.classe).toEqual({ id: 'classe-2', codigo: '020', nome: 'Processos' });
    });

    it('returns the Classe (id, código e nome)', () => {
      const dto = service.toResponseDto(makeDocument());

      expect(dto.classeId).toBe('classe-1');
      expect(dto.classe).toEqual({ id: 'classe-1', codigo: '010.1', nome: 'Contratos' });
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
        adicional('dept-1'),
        adicional('dept-2'),
      ]);
      documentAccessUserRepo.find.mockResolvedValue([liberacao('user-9')]);

      const result = await service.getAccessGrants('doc-1');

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
