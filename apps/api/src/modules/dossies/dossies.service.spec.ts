import { Test, type TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { USER_PERMISSIONS_SERVICE } from '../../common/guards/permissions.guard';
import { Department, ROLE } from '@ged/database';
import type { Dossie, UserDepartment } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { ClassesService } from '../classes/classes.service';
import { NivelAcessoCascataService } from '../nivel-acesso/nivel-acesso-cascata.service';
import { ModoUsoService } from '../modo-uso/modo-uso.service';
import { ARQUIVO_REPOSITORY } from '../arquivos/arquivos.service';
import { DossiesService, DOSSIE_REPOSITORY } from './dossies.service';
import type { IDossieRepository } from './interfaces/dossie-repository.interface';
import { acessoDoToken, contaDoTokenEm } from '../../../test/fakes/acesso.fakes';

// Modo RED: Classe opcional. A obrigatoriedade no GED é coberta em
// test/integration/classificar-documentos.integration.spec.ts.
const modoRed = { permite: jest.fn(async (modos: readonly string[]) => modos.includes('RED')) };

const makeJwtPayload = (overrides: Partial<JwtPayload> = {}): JwtPayload => ({
  sub: 'user-1',
  email: 'user@ged.local',
  role: ROLE.ADMIN,
  ...overrides,
});

const makeUserDepartment = (departamentoId: string): UserDepartment =>
  ({ departamentoId }) as UserDepartment;

const makeDossie = (overrides: Partial<Dossie> = {}): Dossie =>
  ({
    id: 'dossie-1',
    nome: 'Contratos 2026',
    descricao: null,
    status: 'ABERTO',
    dataAbertura: new Date('2026-01-01'),
    dataEncerramento: null,
    departamentoId: 'dept-1',
    arquivoId: null,
    classeId: null,
    temporalidadeId: null,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    departamento: {} as Department,
    arquivo: null,
    ...overrides,
  }) as Dossie;

const makeDepartment = (overrides: Partial<Department> = {}): Department =>
  ({
    id: 'dept-1',
    nome: 'Financeiro',
    descricao: null,
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    usuarioDepartamentos: [],
    ...overrides,
  }) as Department;

describe('DossiesService', () => {
  let service: DossiesService;
  let mockRepository: jest.Mocked<IDossieRepository>;
  let mockDepartmentRepository: { findOne: jest.Mock };
  let mockArquivoRepository: { findById: jest.Mock };
  let mockUserDepartmentsService: jest.Mocked<Pick<UserDepartmentsService, 'findByUserId'>>;
  let mockClassesService: jest.Mocked<Pick<ClassesService, 'resolverClassificacao'>>;
  let permissionChecker: { hasPermission: jest.Mock };

  beforeEach(async () => {
    mockRepository = {
      findAll: jest.fn(),
      count: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      countDocumentsByDossie: jest.fn().mockResolvedValue(new Map()),
      reclassificar: jest.fn(),
      temDocumentoForaDaFaseCorrente: jest.fn().mockResolvedValue(false),
      encerrar: jest.fn(),
      reabrir: jest.fn(),
    };
    mockClassesService = { resolverClassificacao: jest.fn() };

    mockDepartmentRepository = {
      findOne: jest.fn(),
    };

    mockArquivoRepository = {
      findById: jest.fn(),
    };

    mockUserDepartmentsService = { findByUserId: jest.fn() };
    permissionChecker = { hasPermission: jest.fn().mockResolvedValue(false) };

    const testModule: TestingModule = await Test.createTestingModule({
      providers: [
        DossiesService,
        { provide: ModoUsoService, useValue: modoRed },
        { provide: DOSSIE_REPOSITORY, useValue: mockRepository },
        { provide: getRepositoryToken(Department), useValue: mockDepartmentRepository },
        { provide: ARQUIVO_REPOSITORY, useValue: mockArquivoRepository },
        { provide: UserDepartmentsService, useValue: mockUserDepartmentsService },
        contaDoTokenEm(() => ['dept-1']),
        { provide: ClassesService, useValue: mockClassesService },
        { provide: NivelAcessoCascataService, useValue: { aplicarAoDossie: jest.fn() } },
        { provide: USER_PERMISSIONS_SERVICE, useValue: permissionChecker },
      ],
    }).compile();

    service = testModule.get<DossiesService>(DossiesService);
  });

  describe('findAll', () => {
    it('should return all dossiês for a privileged user', async () => {
      const page = { data: [makeDossie()], total: 1, page: 1, limit: 20 };
      mockRepository.findAll.mockResolvedValue(page);

      const result = await service.findAll({}, makeJwtPayload({ role: ROLE.ADMIN }));

      expect(result).toEqual(page);
      expect(mockRepository.findAll).toHaveBeenCalledWith({});
      expect(mockUserDepartmentsService.findByUserId).not.toHaveBeenCalled();
    });

    it('should filter by departamentoId when provided by a privileged user', async () => {
      const page = { data: [makeDossie()], total: 1, page: 1, limit: 20 };
      mockRepository.findAll.mockResolvedValue(page);

      const result = await service.findAll(
        { departamentoId: 'dept-1' },
        makeJwtPayload({ role: ROLE.ADMIN }),
      );

      expect(result).toEqual(page);
      expect(mockRepository.findAll).toHaveBeenCalledWith({ departamentoId: 'dept-1' });
    });

    it('should forward arquivoId, semArquivo and search to the repository', async () => {
      const page = { data: [], total: 0, page: 1, limit: 20 };
      mockRepository.findAll.mockResolvedValue(page);

      await service.findAll(
        { arquivoId: 'arquivo-1', semArquivo: false, search: 'contrato' },
        makeJwtPayload({ role: ROLE.ADMIN }),
      );

      expect(mockRepository.findAll).toHaveBeenCalledWith({
        arquivoId: 'arquivo-1',
        semArquivo: false,
        search: 'contrato',
      });
    });

    it('should scope a VIEWER to their departamentos via allowedDepartamentoIds', async () => {
      const page = { data: [makeDossie()], total: 1, page: 1, limit: 20 };
      mockRepository.findAll.mockResolvedValue(page);
      mockUserDepartmentsService.findByUserId.mockResolvedValue([
        makeUserDepartment('dept-1'),
        makeUserDepartment('dept-2'),
      ]);

      const result = await service.findAll(
        {},
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result).toEqual(page);
      expect(mockRepository.findAll).toHaveBeenCalledWith({
        allowedDepartamentoIds: ['dept-1', 'dept-2'],
      });
    });

    it('should return an empty page without querying when a VIEWER has no departamentos', async () => {
      mockUserDepartmentsService.findByUserId.mockResolvedValue([]);

      const result = await service.findAll(
        {},
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result).toEqual({ data: [], total: 0, page: 1, limit: 20 });
      expect(mockRepository.findAll).not.toHaveBeenCalled();
    });

    it('should return an empty page when a VIEWER filters by a departamento outside their scope', async () => {
      mockUserDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);

      const result = await service.findAll(
        { departamentoId: 'dept-9' },
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result).toEqual({ data: [], total: 0, page: 1, limit: 20 });
      expect(mockRepository.findAll).not.toHaveBeenCalled();
    });
  });

  describe('countDocumentsByDossie', () => {
    it('should count what a privileged user sees', async () => {
      mockRepository.countDocumentsByDossie.mockResolvedValue(new Map([['dossie-1', 5]]));

      const result = await service.countDocumentsByDossie(
        ['dossie-1'],
        makeJwtPayload({ role: ROLE.ADMIN }),
      );

      expect(result.get('dossie-1')).toBe(5);
      expect(mockRepository.countDocumentsByDossie).toHaveBeenCalledWith(
        ['dossie-1'],
        acessoDoToken(makeJwtPayload({ role: ROLE.ADMIN })),
      );
    });

    it('should count what a non-privileged user sees through their departamentos', async () => {
      mockRepository.countDocumentsByDossie.mockResolvedValue(new Map());

      const viewer = makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER });
      await service.countDocumentsByDossie(['dossie-1'], viewer);

      expect(mockRepository.countDocumentsByDossie).toHaveBeenCalledWith(
        ['dossie-1'],
        acessoDoToken(viewer, ['dept-1']),
      );
    });
  });

  describe('findOne', () => {
    it('should return a dossiê when found', async () => {
      const dossie = makeDossie();
      mockRepository.findById.mockResolvedValue(dossie);

      const result = await service.findOne('dossie-1');

      expect(result).toEqual(dossie);
    });

    it('should throw NotFoundException when dossiê not found', async () => {
      mockRepository.findById.mockResolvedValue(null);

      await expect(service.findOne('non-existent')).rejects.toThrow(NotFoundException);
    });

    it('should return the dossiê for a VIEWER of the same departamento', async () => {
      mockRepository.findById.mockResolvedValue(makeDossie({ departamentoId: 'dept-1' }));
      mockUserDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);

      const result = await service.findOne(
        'dossie-1',
        makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER }),
      );

      expect(result.departamentoId).toBe('dept-1');
    });

    it('should throw NotFoundException when a VIEWER accesses a dossiê outside their departamentos', async () => {
      mockRepository.findById.mockResolvedValue(makeDossie({ departamentoId: 'dept-2' }));
      mockUserDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);

      await expect(
        service.findOne('dossie-1', makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER })),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create a dossiê when departamento exists', async () => {
      const dossie = makeDossie();
      mockDepartmentRepository.findOne.mockResolvedValue(makeDepartment());
      mockRepository.create.mockResolvedValue(dossie);

      const result = await service.create(
        { nome: 'Contratos 2026', departamentoId: 'dept-1' },
        makeJwtPayload(),
      );

      expect(result).toEqual(dossie);
      expect(mockDepartmentRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'dept-1' },
      });
      expect(mockRepository.create).toHaveBeenCalledWith({
        nome: 'Contratos 2026',
        departamentoId: 'dept-1',
        nivelAcesso: 'RESTRITO',
      });
    });

    it('should throw BadRequestException when departamento does not exist', async () => {
      mockDepartmentRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create(
          { nome: 'Contratos 2026', departamentoId: 'non-existent' },
          makeJwtPayload(),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(mockRepository.create).not.toHaveBeenCalled();
    });

    it('should create a dossiê linked to an open arquivo in the same departamento', async () => {
      const dossie = makeDossie({ arquivoId: 'arquivo-1' });
      mockDepartmentRepository.findOne.mockResolvedValue(makeDepartment());
      mockArquivoRepository.findById.mockResolvedValue({
        id: 'arquivo-1',
        departamentoId: 'dept-1',
        status: 'ABERTO',
      });
      mockRepository.create.mockResolvedValue(dossie);

      const result = await service.create(
        {
          nome: 'Contratos 2026',
          departamentoId: 'dept-1',
          arquivoId: 'arquivo-1',
        },
        makeJwtPayload(),
      );

      expect(result).toEqual(dossie);
    });

    it('should throw BadRequestException when arquivoId does not exist', async () => {
      mockDepartmentRepository.findOne.mockResolvedValue(makeDepartment());
      mockArquivoRepository.findById.mockResolvedValue(null);

      await expect(
        service.create(
          { nome: 'Contratos 2026', departamentoId: 'dept-1', arquivoId: 'non-existent' },
          makeJwtPayload(),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(mockRepository.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when arquivo belongs to a different departamento', async () => {
      mockDepartmentRepository.findOne.mockResolvedValue(makeDepartment());
      mockArquivoRepository.findById.mockResolvedValue({
        id: 'arquivo-1',
        departamentoId: 'dept-2',
        status: 'ABERTO',
      });

      await expect(
        service.create(
          { nome: 'Contratos 2026', departamentoId: 'dept-1', arquivoId: 'arquivo-1' },
          makeJwtPayload(),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(mockRepository.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when arquivo is ENCERRADO', async () => {
      mockDepartmentRepository.findOne.mockResolvedValue(makeDepartment());
      mockArquivoRepository.findById.mockResolvedValue({
        id: 'arquivo-1',
        departamentoId: 'dept-1',
        status: 'ENCERRADO',
      });

      await expect(
        service.create(
          { nome: 'Contratos 2026', departamentoId: 'dept-1', arquivoId: 'arquivo-1' },
          makeJwtPayload(),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(mockRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('should update a dossiê when it exists', async () => {
      const dossie = makeDossie();
      const updated = makeDossie({ nome: 'Contratos 2026 v2' });
      mockRepository.findById.mockResolvedValue(dossie);
      mockRepository.update.mockResolvedValue(updated);

      const result = await service.update(
        'dossie-1',
        { nome: 'Contratos 2026 v2' },
        makeJwtPayload(),
      );

      expect(result).toEqual({ dossie: updated, alteracoesEmCascata: [] });
      expect(mockRepository.update).toHaveBeenCalledWith('dossie-1', {
        nome: 'Contratos 2026 v2',
      });
    });

    it('should throw NotFoundException when dossiê does not exist', async () => {
      mockRepository.findById.mockResolvedValue(null);

      await expect(service.update('non-existent', { nome: 'x' }, makeJwtPayload())).rejects.toThrow(
        NotFoundException,
      );
      expect(mockRepository.update).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when a VIEWER updates a dossiê outside their departamentos', async () => {
      mockRepository.findById.mockResolvedValue(makeDossie({ departamentoId: 'dept-2' }));
      mockUserDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);

      await expect(
        service.update('dossie-1', { nome: 'Outro' }, makeJwtPayload({ role: ROLE.VIEWER })),
      ).rejects.toThrow(NotFoundException);
      expect(mockRepository.update).not.toHaveBeenCalled();
    });

    it('should validate arquivoId against the dossiê current departamento on update', async () => {
      mockRepository.findById.mockResolvedValue(makeDossie({ departamentoId: 'dept-1' }));
      mockArquivoRepository.findById.mockResolvedValue({
        id: 'arquivo-1',
        departamentoId: 'dept-2',
        status: 'ABERTO',
      });

      await expect(
        service.update('dossie-1', { arquivoId: 'arquivo-1' }, makeJwtPayload()),
      ).rejects.toThrow(BadRequestException);
      expect(mockRepository.update).not.toHaveBeenCalled();
    });
  });

  describe('Classe', () => {
    it('should create a dossiê with a Classe validated for its departamento', async () => {
      mockDepartmentRepository.findOne.mockResolvedValue(makeDepartment());
      mockClassesService.resolverClassificacao.mockResolvedValue({
        classeId: 'classe-1',
        temporalidadeId: 't-1',
      });
      mockRepository.create.mockResolvedValue(makeDossie({ classeId: 'classe-1' }));

      const result = await service.create(
        {
          nome: 'Contratos 2026',
          departamentoId: 'dept-1',
          classeId: 'classe-1',
        },
        makeJwtPayload(),
      );

      expect(mockClassesService.resolverClassificacao).toHaveBeenCalledWith('classe-1', 'dept-1');
      expect(mockRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ classeId: 'classe-1' }),
      );
      expect(result.classeId).toBe('classe-1');
    });

    it('should not create a dossiê when the Classe is not classificável', async () => {
      mockDepartmentRepository.findOne.mockResolvedValue(makeDepartment());
      mockClassesService.resolverClassificacao.mockRejectedValue(
        new BadRequestException('Só Classe folha recebe Dossiês e Documentos'),
      );

      await expect(
        service.create(
          { nome: 'Contratos', departamentoId: 'dept-1', classeId: 'classe-mae' },
          makeJwtPayload(),
        ),
      ).rejects.toThrow(new BadRequestException('Só Classe folha recebe Dossiês e Documentos'));
      expect(mockRepository.create).not.toHaveBeenCalled();
    });

    it('should reclassify the dossiê and its documents with the vigente Temporalidade when the Classe changes', async () => {
      mockRepository.findById.mockResolvedValue(makeDossie({ classeId: 'classe-1' }));
      mockClassesService.resolverClassificacao.mockResolvedValue({
        classeId: 'classe-2',
        temporalidadeId: 't-2-v3',
      });
      mockRepository.update.mockResolvedValue(makeDossie({ classeId: 'classe-2' }));

      await service.update('dossie-1', { classeId: 'classe-2' }, makeJwtPayload());

      expect(mockClassesService.resolverClassificacao).toHaveBeenCalledWith('classe-2', 'dept-1');
      expect(mockRepository.reclassificar).toHaveBeenCalledWith('dossie-1', 'classe-2', 't-2-v3');
    });

    it('should refuse with 403 when a user without DOCUMENTS_CLASSIFY changes the Classe', async () => {
      mockRepository.findById.mockResolvedValue(makeDossie({ classeId: 'classe-1' }));
      mockUserDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);

      await expect(
        service.update('dossie-1', { classeId: 'classe-2' }, makeJwtPayload({ role: ROLE.VIEWER })),
      ).rejects.toThrow(new ForbiddenException('Você não tem permissão para classificar documentos'));
      expect(permissionChecker.hasPermission).toHaveBeenCalledWith('user-1', 'DOCUMENTS_CLASSIFY');
      expect(mockRepository.reclassificar).not.toHaveBeenCalled();
    });

    it('should reclassify for a user holding DOCUMENTS_CLASSIFY', async () => {
      mockRepository.findById.mockResolvedValue(makeDossie({ classeId: 'classe-1' }));
      mockUserDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);
      permissionChecker.hasPermission.mockResolvedValue(true);
      mockClassesService.resolverClassificacao.mockResolvedValue({
        classeId: 'classe-2',
        temporalidadeId: 't-2',
      });

      await service.update('dossie-1', { classeId: 'classe-2' }, makeJwtPayload({ role: ROLE.VIEWER }));

      expect(mockRepository.reclassificar).toHaveBeenCalledWith('dossie-1', 'classe-2', 't-2');
    });

    it('should not reclassify when the Classe is unchanged', async () => {
      mockRepository.findById.mockResolvedValue(makeDossie({ classeId: 'classe-1' }));
      mockRepository.update.mockResolvedValue(makeDossie({ classeId: 'classe-1' }));

      await service.update('dossie-1', { classeId: 'classe-1', nome: 'Novo' }, makeJwtPayload());

      expect(mockClassesService.resolverClassificacao).not.toHaveBeenCalled();
      expect(mockRepository.reclassificar).not.toHaveBeenCalled();
      expect(mockRepository.update).toHaveBeenCalledWith('dossie-1', { nome: 'Novo' });
    });
  });

  describe('remove', () => {
    it('should remove a dossiê when it exists', async () => {
      mockRepository.findById.mockResolvedValue(makeDossie());
      mockRepository.delete.mockResolvedValue(undefined);

      await expect(service.remove('dossie-1', makeJwtPayload())).resolves.toBeUndefined();
      expect(mockRepository.delete).toHaveBeenCalledWith('dossie-1', null);
    });

    it('should throw NotFoundException when dossiê does not exist', async () => {
      mockRepository.findById.mockResolvedValue(null);

      await expect(service.remove('non-existent', makeJwtPayload())).rejects.toThrow(
        NotFoundException,
      );
      expect(mockRepository.delete).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when a VIEWER removes a dossiê outside their departamentos', async () => {
      mockRepository.findById.mockResolvedValue(makeDossie({ departamentoId: 'dept-2' }));
      mockUserDepartmentsService.findByUserId.mockResolvedValue([makeUserDepartment('dept-1')]);

      await expect(
        service.remove('dossie-1', makeJwtPayload({ role: ROLE.VIEWER })),
      ).rejects.toThrow(NotFoundException);
      expect(mockRepository.delete).not.toHaveBeenCalled();
    });

    it('should refuse with 409 when a document of the dossiê left the Fase Corrente', async () => {
      mockRepository.findById.mockResolvedValue(makeDossie());
      mockRepository.temDocumentoForaDaFaseCorrente.mockResolvedValue(true);

      await expect(service.remove('dossie-1', makeJwtPayload())).rejects.toThrow(
        new ConflictException('Dossiê com documento fora da Fase Corrente não pode ser excluído'),
      );
      expect(mockRepository.delete).not.toHaveBeenCalled();
    });
  });
});
