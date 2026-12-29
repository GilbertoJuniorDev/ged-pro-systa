import { Test, type TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ARQUIVO_STATUS, Department, ROLE } from '@ged/database';
import type { Arquivo } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { NivelAcessoCascataService } from '../nivel-acesso/nivel-acesso-cascata.service';
import { ClassesService } from '../classes/classes.service';
import { EnderecamentoService } from '../enderecamento/enderecamento.service';
import { ArquivosService, ARQUIVO_REPOSITORY } from './arquivos.service';
import { CreateArquivoUseCase } from './use-cases/create-arquivo.use-case';
import { acessoDoToken, contaDoTokenEm } from '../../../test/fakes/acesso.fakes';
import type { IArquivoRepository } from './interfaces/arquivo-repository.interface';

const makeJwtPayload = (overrides: Partial<JwtPayload> = {}): JwtPayload => ({
  sub: 'user-1',
  email: 'user@ged.local',
  role: ROLE.ADMIN,
  ...overrides,
});

const makeArquivo = (overrides: Partial<Arquivo> = {}): Arquivo =>
  ({
    id: 'arquivo-1',
    codigo: '2026-001',
    ano: 2026,
    sequencia: 1,
    nome: 'Contratos 2026',
    descricao: null,
    status: ARQUIVO_STATUS.ABERTO,
    dataEncerramento: null,
    encerradoPorId: null,
    enderecamentoId: null,
    enderecamento: null,
    suporte: 'FISICO',
    responsavelId: null,
    responsavel: null,
    dataAbertura: '2026-01-01',
    departamentoId: 'dept-1',
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    departamento: {} as Department,
    ...overrides,
  }) as Arquivo;

describe('ArquivosService', () => {
  let service: ArquivosService;
  let mockRepository: jest.Mocked<IArquivoRepository>;
  let mockDepartmentRepository: { find: jest.Mock };
  // Onde o VIEWER tem perfil, com tudo menos "Acessar sigilosos".
  let departamentos: readonly string[];
  let mockCreateArquivoUseCase: jest.Mocked<Pick<CreateArquivoUseCase, 'execute'>>;

  beforeEach(async () => {
    mockRepository = {
      findAll: jest.fn(),
      count: jest.fn(),
      findById: jest.fn(),
      findIdsEncerrados: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findAdicionais: jest.fn().mockResolvedValue([]),
      findAdicionaisByArquivos: jest.fn().mockResolvedValue(new Map()),
      syncAdicionais: jest.fn(),
      countDossiesByArquivo: jest.fn().mockResolvedValue(new Map()),
      findDossiesAbertos: jest.fn().mockResolvedValue([]),
      encerrar: jest.fn(),
      temDocumentoForaDaFaseCorrente: jest.fn().mockResolvedValue(false),
      temDocumentoOculto: jest.fn().mockResolvedValue(false),
      findResponsavel: jest.fn().mockResolvedValue(null),
      findResponsaveisDisponiveis: jest.fn().mockResolvedValue([]),
    };

    mockDepartmentRepository = { find: jest.fn() };
    departamentos = ['dept-1'];
    mockCreateArquivoUseCase = { execute: jest.fn() };

    const testModule: TestingModule = await Test.createTestingModule({
      providers: [
        ArquivosService,
        { provide: ARQUIVO_REPOSITORY, useValue: mockRepository },
        { provide: getRepositoryToken(Department), useValue: mockDepartmentRepository },
        contaDoTokenEm(() => departamentos),
        { provide: CreateArquivoUseCase, useValue: mockCreateArquivoUseCase },
        { provide: NivelAcessoCascataService, useValue: { aplicarAoArquivo: jest.fn() } },
        { provide: ClassesService, useValue: { temporalidadeVigente: jest.fn() } },
        { provide: EnderecamentoService, useValue: { assertExiste: jest.fn(), idsDaSubarvore: jest.fn() } },
      ],
    }).compile();

    service = testModule.get<ArquivosService>(ArquivosService);
  });

  describe('findAll', () => {
    it.each([
      ['an ADMIN', makeJwtPayload({ role: ROLE.ADMIN }), []],
      ['a VIEWER', makeJwtPayload({ role: ROLE.VIEWER }), ['dept-1']],
    ])('should ask the repository for the filters as seen by %s', async (_quem, user, onde) => {
      const paginated = { data: [makeArquivo()], total: 1, page: 1, limit: 20 };
      mockRepository.findAll.mockResolvedValue(paginated);

      expect(await service.findAll({ departamentoId: 'dept-9', search: 'x' }, user)).toEqual(paginated);

      expect(mockRepository.findAll).toHaveBeenCalledWith({
        departamentoId: 'dept-9',
        search: 'x',
        acesso: acessoDoToken(user, onde),
      });
    });
  });

  describe('findOne', () => {
    it('should throw NotFoundException when arquivo not found', async () => {
      mockRepository.findById.mockResolvedValue(null);

      await expect(service.findOne('non-existent', makeJwtPayload())).rejects.toThrow(NotFoundException);
    });

    it('should allow access when user departamento matches the arquivo owner', async () => {
      mockRepository.findById.mockResolvedValue(makeArquivo({ departamentoId: 'dept-1' }));
      departamentos = ['dept-1'];

      const result = await service.findOne('arquivo-1', makeJwtPayload({ role: ROLE.VIEWER }));

      expect(result.departamentoId).toBe('dept-1');
    });

    it('should allow access when user departamento matches an arquivo_department link', async () => {
      mockRepository.findById.mockResolvedValue(makeArquivo({ departamentoId: 'dept-1' }));
      mockRepository.findAdicionais.mockResolvedValue([{ departamentoId: 'dept-2', nome: 'RH', tipo: 'LEITURA' }]);
      departamentos = ['dept-2'];

      const result = await service.findOne('arquivo-1', makeJwtPayload({ role: ROLE.VIEWER }));

      expect(result.id).toBe('arquivo-1');
    });

    it('should throw NotFoundException when a VIEWER is outside both owner and linked departamentos', async () => {
      mockRepository.findById.mockResolvedValue(makeArquivo({ departamentoId: 'dept-1' }));
      mockRepository.findAdicionais.mockResolvedValue([]);
      departamentos = ['dept-9'];

      await expect(
        service.findOne('arquivo-1', makeJwtPayload({ role: ROLE.VIEWER })),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('should throw ConflictException when arquivo is ENCERRADO', async () => {
      mockRepository.findById.mockResolvedValue(makeArquivo({ status: ARQUIVO_STATUS.ENCERRADO }));

      await expect(service.update('arquivo-1', { nome: 'x' }, makeJwtPayload())).rejects.toThrow(ConflictException);
      expect(mockRepository.update).not.toHaveBeenCalled();
    });

    it('should update scalar fields when arquivo is ABERTO', async () => {
      const updated = makeArquivo({ nome: 'Novo nome' });
      mockRepository.findById.mockResolvedValue(makeArquivo());
      mockRepository.update.mockResolvedValue(updated);

      const result = await service.update('arquivo-1', { nome: 'Novo nome' }, makeJwtPayload());

      expect(result).toEqual({ arquivo: updated, alteracoesEmCascata: [] });
      expect(mockRepository.update).toHaveBeenCalledWith('arquivo-1', { nome: 'Novo nome' });
    });

    it('should throw BadRequestException when a linked departamento does not exist', async () => {
      mockRepository.findById.mockResolvedValue(makeArquivo());
      mockDepartmentRepository.find.mockResolvedValue([]);

      await expect(
        service.update('arquivo-1', { departamentosAdicionais: [{ departamentoId: 'dept-9' }] }, makeJwtPayload()),
      ).rejects.toThrow(BadRequestException);
      expect(mockRepository.syncAdicionais).not.toHaveBeenCalled();
    });

    it('should sync departamentos excluding the owner departamento', async () => {
      mockRepository.findById.mockResolvedValue(makeArquivo({ departamentoId: 'dept-1' }));
      mockDepartmentRepository.find.mockResolvedValue([{ id: 'dept-2' }]);
      mockRepository.update.mockResolvedValue(makeArquivo());

      const departamentosAdicionais = [{ departamentoId: 'dept-1' }, { departamentoId: 'dept-2' }];
      await service.update('arquivo-1', { departamentosAdicionais }, makeJwtPayload());

      expect(mockRepository.syncAdicionais).toHaveBeenCalledWith('arquivo-1', [
        { departamentoId: 'dept-2', tipo: 'LEITURA' },
      ]);
    });
  });

  describe('remove', () => {
    it('should remove an arquivo when it exists', async () => {
      mockRepository.findById.mockResolvedValue(makeArquivo());
      mockRepository.delete.mockResolvedValue(undefined);

      await expect(service.remove('arquivo-1', makeJwtPayload())).resolves.toBeUndefined();
    });

    it('should throw ConflictException when removal violates a foreign key', async () => {
      mockRepository.findById.mockResolvedValue(makeArquivo());
      mockRepository.delete.mockRejectedValue({ code: '23503' });

      await expect(service.remove('arquivo-1', makeJwtPayload())).rejects.toThrow(ConflictException);
    });
  });
});
