import { Test, type TestingModule } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Department } from '@ged/database';
import type { Dossie } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { ClassesService } from '../classes/classes.service';
import { AtualizarDossieUseCase } from './use-cases/atualizar-dossie.use-case';
import { NivelAcessoCascataService } from '../nivel-acesso/nivel-acesso-cascata.service';
import { ModoUsoService } from '../modo-uso/modo-uso.service';
import { DossiesController } from './dossies.controller';
import { ARQUIVO_REPOSITORY } from '../arquivos/arquivos.service';
import { DossiesService, DOSSIE_REPOSITORY } from './dossies.service';
import type { CreateDossieDto } from './dto/create-dossie.dto';
import type { UpdateDossieDto } from './dto/update-dossie.dto';
import { contaDoToken } from '../../../test/fakes/acesso.fakes';

// Modo RED: Classe opcional. A obrigatoriedade no GED é coberta em
// test/integration/classificar-documentos.integration.spec.ts.
const modoRed = { permite: jest.fn(async (modos: readonly string[]) => modos.includes('RED')) };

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
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    departamento: {} as Department,
    arquivo: null,
    ...overrides,
  }) as Dossie;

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

describe('DossiesController', () => {
  let controller: DossiesController;
  let dossiesService: jest.Mocked<DossiesService>;
  let auditLogsService: jest.Mocked<Pick<AuditLogsService, 'log'>>;
  let mockRepository: {
    findAll: jest.Mock;
    findById: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    countDocumentsByDossie: jest.Mock;
  };

  beforeEach(async () => {
    mockRepository = {
      findAll: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      countDocumentsByDossie: jest.fn().mockResolvedValue(new Map()),
    };

    const mockDepartmentRepository = {
      findOne: jest.fn(),
    };

    const mockArquivoRepository = {
      findById: jest.fn(),
    };

    auditLogsService = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [DossiesController],
      providers: [
        DossiesService,
        { provide: ModoUsoService, useValue: modoRed },
        { provide: DOSSIE_REPOSITORY, useValue: mockRepository },
        { provide: getRepositoryToken(Department), useValue: mockDepartmentRepository },
        { provide: ARQUIVO_REPOSITORY, useValue: mockArquivoRepository },
        { provide: AuditLogsService, useValue: auditLogsService },
        contaDoToken,
        { provide: ClassesService, useValue: { resolverClassificacao: jest.fn() } },
        AtualizarDossieUseCase,
        { provide: getDataSourceToken(), useValue: { transaction: (escrever: (manager: object) => unknown) => escrever({ findOne: () => Promise.resolve({}) }) } },
        { provide: NivelAcessoCascataService, useValue: { aplicarAoDossie: jest.fn() } },
        { provide: ModoUsoService, useValue: { permite: jest.fn().mockResolvedValue(true) } },
      ],
    })
      .compile();

    controller = module.get(DossiesController);
    dossiesService = module.get(DossiesService) as jest.Mocked<DossiesService>;
  });

  describe('findAll', () => {
    it('should return a paginated list of dossiês as DossieResponseDto', async () => {
      const dossies = [makeDossie(), makeDossie({ id: 'dossie-2', nome: 'RH 2026' })];
      mockRepository.findAll.mockResolvedValue({ data: dossies, total: 2, page: 1, limit: 20 });
      mockRepository.countDocumentsByDossie.mockResolvedValue(new Map([['dossie-2', 4]]));

      const result = await controller.findAll({ departamentoId: 'dept-1' }, makeJwtPayload());

      expect(result.total).toBe(2);
      expect(result.data).toHaveLength(2);
      expect(result.data[0]).toEqual(
        expect.objectContaining({ id: 'dossie-1', nome: 'Contratos 2026', documentsCount: 0 }),
      );
      expect(result.data[1]).toEqual(
        expect.objectContaining({ id: 'dossie-2', documentsCount: 4 }),
      );
    });

    it('should say the code, the name and whether the Arquivo is closed, and nothing else of it', async () => {
      const daLista = { id: 'a1', codigo: 'FIN-2026-001', nome: 'Contratos', status: 'ENCERRADO' };
      const arquivo = { ...daLista, descricao: 'interna' } as Dossie['arquivo'];
      mockRepository.findAll.mockResolvedValue({ data: [makeDossie({ arquivoId: 'a1', arquivo })], total: 1, page: 1, limit: 20 });

      const { data } = await controller.findAll({ departamentoId: 'dept-1' }, makeJwtPayload());

      expect(data[0]?.arquivo).toEqual(daLista);
    });

    it('should pass departamentoId filter through to the service', async () => {
      mockRepository.findAll.mockResolvedValue({ data: [makeDossie()], total: 1, page: 1, limit: 20 });

      await controller.findAll({ departamentoId: 'dept-1' }, makeJwtPayload());

      expect(mockRepository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ departamentoId: 'dept-1' }),
      );
    });
  });

  describe('findOne', () => {
    it('should return a dossiê by id', async () => {
      jest.spyOn(dossiesService, 'findOne').mockResolvedValue(makeDossie());

      const result = await controller.findOne('dossie-1', makeJwtPayload());

      expect(result.id).toBe('dossie-1');
      expect(dossiesService.findOne).toHaveBeenCalledWith('dossie-1', makeJwtPayload());
    });

    it('should throw NotFoundException when dossiê does not exist', async () => {
      jest.spyOn(dossiesService, 'findOne').mockRejectedValue(new NotFoundException());

      await expect(controller.findOne('non-existent', makeJwtPayload())).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('should create a dossiê and log the action', async () => {
      const created = makeDossie();
      jest.spyOn(dossiesService, 'create').mockResolvedValue(created);
      const dto: CreateDossieDto = { nome: 'Contratos 2026', departamentoId: 'dept-1' };

      const result = await controller.create(makeHttpRequest(), makeJwtPayload(), dto);

      expect(result.id).toBe('dossie-1');
      expect(dossiesService.create).toHaveBeenCalledWith(dto, makeJwtPayload());
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          usuarioId: 'admin-uuid',
          acao: 'CRIAR_DOSSIE',
          entidade: 'Dossie',
          entidadeId: 'dossie-1',
        }),
      );
    });

    it('should throw BadRequestException when departamento does not exist', async () => {
      jest.spyOn(dossiesService, 'create').mockRejectedValue(new BadRequestException());
      const dto: CreateDossieDto = { nome: 'Contratos 2026', departamentoId: 'non-existent' };

      await expect(
        controller.create(makeHttpRequest(), makeJwtPayload(), dto),
      ).rejects.toThrow(BadRequestException);
      expect(auditLogsService.log).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('should update a dossiê and log before/after data', async () => {
      const before = makeDossie();
      const updated = makeDossie({ nome: 'Contratos 2026 v2' });
      jest.spyOn(dossiesService, 'findOne').mockResolvedValue(before);
      jest
        .spyOn(dossiesService, 'update')
        .mockResolvedValue({ dossie: updated, alteracoesEmCascata: [] });
      const dto: UpdateDossieDto = { nome: 'Contratos 2026 v2' };

      const result = await controller.update(makeHttpRequest(), makeJwtPayload(), 'dossie-1', dto);

      expect(result.nome).toBe('Contratos 2026 v2');
      expect(dossiesService.update).toHaveBeenCalledWith('dossie-1', dto, makeJwtPayload());
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'ATUALIZAR_DOSSIE',
          entidade: 'Dossie',
          entidadeId: 'dossie-1',
          dadosAnteriores: expect.objectContaining({ nome: 'Contratos 2026' }),
          dadosNovos: expect.objectContaining({ nome: 'Contratos 2026 v2' }),
        }),
      );
    });

    it('should throw NotFoundException when dossiê does not exist', async () => {
      jest.spyOn(dossiesService, 'findOne').mockRejectedValue(new NotFoundException());

      await expect(
        controller.update(makeHttpRequest(), makeJwtPayload(), 'non-existent', {}),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('should delete a dossiê and log the action', async () => {
      jest.spyOn(dossiesService, 'findOne').mockResolvedValue(makeDossie());
      jest.spyOn(dossiesService, 'remove').mockResolvedValue(undefined);

      await expect(
        controller.remove(makeHttpRequest(), makeJwtPayload(), 'dossie-1'),
      ).resolves.toBeUndefined();
      expect(dossiesService.remove).toHaveBeenCalledWith('dossie-1', makeJwtPayload());
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'DELETAR_DOSSIE',
          entidade: 'Dossie',
          entidadeId: 'dossie-1',
          dadosNovos: null,
        }),
      );
    });

    it('should throw NotFoundException when dossiê does not exist', async () => {
      jest.spyOn(dossiesService, 'findOne').mockRejectedValue(new NotFoundException());

      await expect(
        controller.remove(makeHttpRequest(), makeJwtPayload(), 'non-existent'),
      ).rejects.toThrow(NotFoundException);
      expect(auditLogsService.log).not.toHaveBeenCalled();
    });
  });
});
