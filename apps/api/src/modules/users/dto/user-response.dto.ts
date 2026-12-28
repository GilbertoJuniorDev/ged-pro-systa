import type { User, UserDepartment } from '@ged/database';
import type { PerfilResumoDto, Role, UserDto } from '@ged/types';

const resumo = ({ id, nome }: PerfilResumoDto): PerfilResumoDto => ({ id, nome });

export class UserResponseDto implements Omit<UserDto, 'createdAt'> {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: Role;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly perfilEmpresa: PerfilResumoDto | null;
  readonly departamentos: UserDto['departamentos'];

  /** `user` com o perfil da empresa e `vinculos` com o perfil de cada um. */
  constructor(user: User, vinculos: readonly UserDepartment[]) {
    this.id = user.id;
    this.name = user.name;
    this.email = user.email;
    this.role = user.role;
    this.isActive = user.isActive;
    this.createdAt = user.createdAt;
    this.perfilEmpresa = user.perfilEmpresa && resumo(user.perfilEmpresa);
    this.departamentos = vinculos.map(({ departamentoId, perfil }) => ({
      departamentoId,
      perfil: resumo(perfil),
    }));
  }
}
