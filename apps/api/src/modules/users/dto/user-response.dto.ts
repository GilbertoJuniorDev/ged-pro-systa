import { ROLE, type User, type UserDepartment } from '@ged/database';
import type { ConvitePendenteDto, PerfilResumoDto, UserDto } from '@ged/types';
import { convitePendenteDe } from '../../convites/codigo-do-convite';

const resumo = ({ id, nome }: PerfilResumoDto): PerfilResumoDto => ({ id, nome });

export class UserResponseDto implements Omit<UserDto, 'createdAt' | 'ultimoAcessoEm'> {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly superAdmin: boolean;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly perfilEmpresa: PerfilResumoDto | null;
  readonly departamentos: UserDto['departamentos'];
  readonly convite: ConvitePendenteDto | null;
  readonly ultimoAcessoEm: Date | null;

  /** `user` com o perfil da empresa e `vinculos` com o perfil de cada um. */
  constructor(user: User, vinculos: readonly UserDepartment[]) {
    this.id = user.id;
    this.name = user.name;
    this.email = user.email;
    this.superAdmin = user.role === ROLE.SUPER_ADMIN;
    this.isActive = user.isActive;
    this.createdAt = user.createdAt;
    this.perfilEmpresa = user.perfilEmpresa && resumo(user.perfilEmpresa);
    this.departamentos = vinculos.map(({ departamentoId, perfil }) => ({
      departamentoId,
      perfil: resumo(perfil),
    }));
    this.convite = convitePendenteDe(user);
    this.ultimoAcessoEm = user.ultimoAcessoEm;
  }
}
