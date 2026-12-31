import { Test, type TestingModule } from '@nestjs/testing';
import type { UserDepartment } from '@ged/database';
import { UserDepartmentsService, USER_DEPARTMENT_REPOSITORY } from './user-departments.service';
import type { IUserDepartmentRepository } from './interfaces/user-department-repository.interface';

const mockUd = (overrides: Partial<UserDepartment> = {}): UserDepartment =>
  ({
    id: 'ud-1',
    usuarioId: 'user-1',
    departamentoId: 'dept-1',
    usuario: null as unknown as UserDepartment['usuario'],
    departamento: null as unknown as UserDepartment['departamento'],
    createdAt: new Date('2026-01-01'),
    ...overrides,
  }) as UserDepartment;

describe('UserDepartmentsService', () => {
  let service: UserDepartmentsService;
  let mockRepository: jest.Mocked<IUserDepartmentRepository>;

  beforeEach(async () => {
    mockRepository = {
      findByUserId: jest.fn(),
      findByUserIds: jest.fn(),
    };

    const testModule: TestingModule = await Test.createTestingModule({
      providers: [
        UserDepartmentsService,
        { provide: USER_DEPARTMENT_REPOSITORY, useValue: mockRepository },
      ],
    }).compile();

    service = testModule.get<UserDepartmentsService>(UserDepartmentsService);
  });

  describe('findByUserId', () => {
    it('should return all department links for a user', async () => {
      const items = [mockUd()];
      mockRepository.findByUserId.mockResolvedValue(items);

      const result = await service.findByUserId('user-1');

      expect(result).toEqual(items);
      expect(mockRepository.findByUserId).toHaveBeenCalledWith('user-1');
    });
  });

  describe('findByUserIds', () => {
    it('should group department links by usuarioId into a Map', async () => {
      const items = [
        mockUd({ id: 'ud-1', usuarioId: 'user-1', departamentoId: 'dept-1' }),
        mockUd({ id: 'ud-2', usuarioId: 'user-1', departamentoId: 'dept-2' }),
        mockUd({ id: 'ud-3', usuarioId: 'user-2', departamentoId: 'dept-1' }),
      ];
      mockRepository.findByUserIds.mockResolvedValue(items);

      const result = await service.findByUserIds(['user-1', 'user-2']);

      expect(result.get('user-1')).toHaveLength(2);
      expect(result.get('user-2')).toHaveLength(1);
      expect(mockRepository.findByUserIds).toHaveBeenCalledWith(['user-1', 'user-2']);
    });

    it('should return an empty Map when no links are found', async () => {
      mockRepository.findByUserIds.mockResolvedValue([]);

      const result = await service.findByUserIds(['user-1']);

      expect(result.size).toBe(0);
    });
  });
});
