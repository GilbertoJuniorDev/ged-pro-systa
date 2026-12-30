import { IsString, MaxLength, MinLength } from 'class-validator';
import { SeVeio } from '../../../common/validators/se-veio';
import { NOME_PESSOA_MAX, type UpdateUserPayload } from '@ged/types';
import { PerfisDoUsuarioDto } from './perfis-do-usuario.dto';

export class UpdateUserDto extends PerfisDoUsuarioDto implements UpdateUserPayload {
  // Pode faltar, mas não ser nulo.
  @SeVeio()
  @IsString()
  @MinLength(2)
  @MaxLength(NOME_PESSOA_MAX)
  readonly name?: string;
}
