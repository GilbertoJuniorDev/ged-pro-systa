import type { UserDepartment } from '@ged/database';

export interface IUserDepartmentRepository {
  findByUserId(userId: string): Promise<UserDepartment[]>;
  findByUserIds(userIds: string[]): Promise<UserDepartment[]>;
}
