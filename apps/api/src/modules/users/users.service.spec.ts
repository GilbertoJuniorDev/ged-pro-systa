import { Test } from '@nestjs/testing';
import { ROLE } from '@ged/database';
import { UsersService, USER_REPOSITORY } from './users.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MudancaDeContasService } from '../perfis/concessao/mudanca-de-contas.service';
import type { IUserRepository, CreateUserData } from './interfaces/user-repository.interface';
import type { User } from '@ged/database';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-uuid-1',
    name: 'Test User',
    email: 'test@ged.local',
    passwordHash: 'hashed',
    role: 'VIEWER',
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    documents: [],
    refreshTokens: [],
    ...overrides,
  } as User;
}

describe('UsersService', () => {
  let service: UsersService;
  let mockRepository: jest.Mocked<IUserRepository>;

  beforeEach(async () => {
    mockRepository = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
      findAll: jest.fn(),
      create: jest.fn(),
      updatePassword: jest.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: USER_REPOSITORY, useValue: mockRepository },
        { provide: AuditLogsService, useValue: {} },
        { provide: MudancaDeContasService, useValue: {} },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('findByEmail', () => {
    it('should return user when email exists', async () => {
      const user = makeUser();
      mockRepository.findByEmail.mockResolvedValue(user);

      const result = await service.findByEmail('test@ged.local');

      expect(result).toEqual(user);
      expect(mockRepository.findByEmail).toHaveBeenCalledWith('test@ged.local');
    });

    it('should return null when email does not exist', async () => {
      mockRepository.findByEmail.mockResolvedValue(null);

      const result = await service.findByEmail('unknown@ged.local');

      expect(result).toBeNull();
    });
  });

  describe('findById', () => {
    it('should return user when id exists', async () => {
      const user = makeUser();
      mockRepository.findById.mockResolvedValue(user);

      const result = await service.findById('user-uuid-1');

      expect(result).toEqual(user);
      expect(mockRepository.findById).toHaveBeenCalledWith('user-uuid-1');
    });

    it('should return null when id does not exist', async () => {
      mockRepository.findById.mockResolvedValue(null);

      const result = await service.findById('nonexistent-uuid');

      expect(result).toBeNull();
    });
  });

  describe('findAll', () => {
    it('should return all users when caller is SUPER_ADMIN', async () => {
      const users = [
        makeUser(),
        makeUser({ id: 'user-uuid-2', email: 'other@ged.local' }),
        makeUser({ id: 'user-uuid-3', email: 'super@ged.local', role: ROLE.SUPER_ADMIN }),
      ];
      mockRepository.findAll.mockResolvedValue(users);

      const result = await service.findAll(ROLE.SUPER_ADMIN);

      expect(result).toHaveLength(3);
      expect(mockRepository.findAll).toHaveBeenCalled();
    });

    it('should filter out SUPER_ADMIN users when caller is not SUPER_ADMIN', async () => {
      const users = [
        makeUser(),
        makeUser({ id: 'user-uuid-2', email: 'other@ged.local' }),
        makeUser({ id: 'user-uuid-3', email: 'super@ged.local', role: ROLE.SUPER_ADMIN }),
      ];
      mockRepository.findAll.mockResolvedValue(users);

      const result = await service.findAll(ROLE.ADMIN);

      expect(result).toHaveLength(2);
      expect(result.some((user) => user.role === ROLE.SUPER_ADMIN)).toBe(false);
    });
  });

  describe('create', () => {
    it('should create and return a new user', async () => {
      const data: CreateUserData = {
        name: 'New User',
        email: 'new@ged.local',
        passwordHash: 'hashed-password',
        role: 'VIEWER',
      };
      const created = makeUser({ ...data });
      mockRepository.create.mockResolvedValue(created);

      const result = await service.create(data);

      expect(result).toEqual(created);
      expect(mockRepository.create).toHaveBeenCalledWith(data);
    });
  });
});
