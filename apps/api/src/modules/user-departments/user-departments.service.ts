import { Inject, Injectable } from '@nestjs/common';
import type { UserDepartment } from '@ged/database';
import type { IUserDepartmentRepository } from './interfaces/user-department-repository.interface';

export const USER_DEPARTMENT_REPOSITORY = 'USER_DEPARTMENT_REPOSITORY';

@Injectable()
export class UserDepartmentsService {
  constructor(
    @Inject(USER_DEPARTMENT_REPOSITORY)
    private readonly repository: IUserDepartmentRepository,
  ) {}

  findByUserId(userId: string): Promise<UserDepartment[]> {
    return this.repository.findByUserId(userId);
  }

  async findByUserIds(userIds: string[]): Promise<Map<string, UserDepartment[]>> {
    const rows = await this.repository.findByUserIds(userIds);
    const map = new Map<string, UserDepartment[]>();
    for (const row of rows) {
      const list = map.get(row.usuarioId) ?? [];
      list.push(row);
      map.set(row.usuarioId, list);
    }
    return map;
  }
}
