import { Test, type TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { DepartmentsService, DEPARTMENT_REPOSITORY } from './departments.service';
import type { IDepartmentRepository } from './interfaces/department-repository.interface';
import type { Department } from '@ged/database';

const mockDepartment = (overrides: Partial<Department> = {}): Department =>
  ({
    id: 'dept-1',
    nome: 'Financeiro',
    sigla: 'FIN',
    descricao: null,
    icone: null,
    cor: null,
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    usuarioDepartamentos: [],
    ...overrides,
  }) as Department;

describe('DepartmentsService', () => {
  let service: DepartmentsService;
  let mockRepository: jest.Mocked<IDepartmentRepository>;

  beforeEach(async () => {
    mockRepository = {
      findAllComContagens: jest.fn(),
      findAllActive: jest.fn(),
      findById: jest.fn(),
      findByName: jest.fn(),
      findBySigla: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };

    const testModule: TestingModule = await Test.createTestingModule({
      providers: [
        DepartmentsService,
        { provide: DEPARTMENT_REPOSITORY, useValue: mockRepository },
      ],
    }).compile();

    service = testModule.get<DepartmentsService>(DepartmentsService);
  });

  describe('findAll', () => {
    it('should return all departments', async () => {
      const departments = [{ ...mockDepartment(), usuariosCount: 2, documentosCount: 5 }];
      mockRepository.findAllComContagens.mockResolvedValue(departments);

      const result = await service.findAll();

      expect(result).toEqual(departments);
      expect(mockRepository.findAllComContagens).toHaveBeenCalledTimes(1);
    });
  });

  describe('findAllActive', () => {
    it('should return only active departments', async () => {
      const departments = [mockDepartment()];
      mockRepository.findAllActive.mockResolvedValue(departments);

      const result = await service.findAllActive();

      expect(result).toEqual(departments);
      expect(mockRepository.findAllActive).toHaveBeenCalledTimes(1);
    });
  });

  describe('findOne', () => {
    it('should return a department when found', async () => {
      const department = mockDepartment();
      mockRepository.findById.mockResolvedValue(department);

      const result = await service.findOne('dept-1');

      expect(result).toEqual(department);
    });

    it('should throw NotFoundException when department not found', async () => {
      mockRepository.findById.mockResolvedValue(null);

      await expect(service.findOne('non-existent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create a department when nome is unique', async () => {
      const department = mockDepartment();
      mockRepository.findByName.mockResolvedValue(null);
      mockRepository.create.mockResolvedValue(department);

      mockRepository.findBySigla.mockResolvedValue(null);

      const result = await service.create({ nome: 'Financeiro', sigla: 'FIN' });

      expect(result).toEqual(department);
      expect(mockRepository.create).toHaveBeenCalledWith({ nome: 'Financeiro', sigla: 'FIN' });
    });

    it('should throw ConflictException when nome already exists', async () => {
      mockRepository.findByName.mockResolvedValue(mockDepartment());
      mockRepository.findBySigla.mockResolvedValue(null);

      await expect(service.create({ nome: 'Financeiro', sigla: 'FIN' })).rejects.toThrow(
        ConflictException,
      );
      expect(mockRepository.create).not.toHaveBeenCalled();
    });

    it('should reject a sigla already used by another departamento', async () => {
      mockRepository.findByName.mockResolvedValue(null);
      mockRepository.findBySigla.mockResolvedValue(mockDepartment({ id: 'dept-2', sigla: 'FIN' }));

      await expect(service.create({ nome: 'Fiscal', sigla: 'FIN' })).rejects.toThrow(
        new ConflictException('Já existe um departamento com esta sigla'),
      );
      expect(mockRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('should update a department when it exists and nome is unique', async () => {
      const department = mockDepartment();
      const updated = mockDepartment({ nome: 'Financeiro v2' });
      mockRepository.findById.mockResolvedValue(department);
      mockRepository.findByName.mockResolvedValue(null);
      mockRepository.update.mockResolvedValue(updated);

      const result = await service.update('dept-1', { nome: 'Financeiro v2' });

      expect(result).toEqual(updated);
    });

    it('should throw NotFoundException when department does not exist', async () => {
      mockRepository.findById.mockResolvedValue(null);

      await expect(service.update('non-existent', { nome: 'x' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ConflictException when nome belongs to a different department', async () => {
      mockRepository.findById.mockResolvedValue(mockDepartment({ id: 'dept-1' }));
      mockRepository.findByName.mockResolvedValue(mockDepartment({ id: 'dept-2' }));

      await expect(
        service.update('dept-1', { nome: 'Financeiro' }),
      ).rejects.toThrow(ConflictException);
    });

    it('should allow updating nome when it belongs to the same department', async () => {
      const department = mockDepartment({ id: 'dept-1', nome: 'Financeiro' });
      const updated = mockDepartment({ id: 'dept-1', nome: 'Financeiro Corp' });
      mockRepository.findById.mockResolvedValue(department);
      mockRepository.findByName.mockResolvedValue(department); // same id
      mockRepository.update.mockResolvedValue(updated);

      const result = await service.update('dept-1', { nome: 'Financeiro Corp' });

      expect(result).toEqual(updated);
    });

    it('should reject changing the sigla to one used by another departamento', async () => {
      mockRepository.findById.mockResolvedValue(mockDepartment({ id: 'dept-1', sigla: 'FIN' }));
      mockRepository.findBySigla.mockResolvedValue(mockDepartment({ id: 'dept-2', sigla: 'RH' }));

      await expect(service.update('dept-1', { sigla: 'RH' })).rejects.toThrow(
        new ConflictException('Já existe um departamento com esta sigla'),
      );
      expect(mockRepository.update).not.toHaveBeenCalled();
    });

    it('should allow editing the sigla when no other departamento uses it', async () => {
      const updated = mockDepartment({ id: 'dept-1', sigla: 'FINC' });
      mockRepository.findById.mockResolvedValue(mockDepartment({ id: 'dept-1', sigla: 'FIN' }));
      mockRepository.findBySigla.mockResolvedValue(null);
      mockRepository.update.mockResolvedValue(updated);

      const result = await service.update('dept-1', { sigla: 'FINC' });

      expect(result).toEqual(updated);
      expect(mockRepository.update).toHaveBeenCalledWith('dept-1', { sigla: 'FINC' });
    });

    it('should allow updating isActive without touching nome uniqueness', async () => {
      const department = mockDepartment();
      const updated = mockDepartment({ isActive: false });
      mockRepository.findById.mockResolvedValue(department);
      mockRepository.update.mockResolvedValue(updated);

      const result = await service.update('dept-1', { isActive: false });

      expect(result).toEqual(updated);
      expect(mockRepository.findByName).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('should remove a department when it exists', async () => {
      mockRepository.findById.mockResolvedValue(mockDepartment());
      mockRepository.delete.mockResolvedValue(undefined);

      await expect(service.remove('dept-1')).resolves.toBeUndefined();
      expect(mockRepository.delete).toHaveBeenCalledWith('dept-1');
    });

    it('should throw NotFoundException when department does not exist', async () => {
      mockRepository.findById.mockResolvedValue(null);

      await expect(service.remove('non-existent')).rejects.toThrow(NotFoundException);
      expect(mockRepository.delete).not.toHaveBeenCalled();
    });
  });
});
