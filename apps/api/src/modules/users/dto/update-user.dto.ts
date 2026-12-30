import { IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { NOME_PESSOA_MAX, type UpdateUserPayload } from '@ged/types';
import { PerfisDoUsuarioDto } from './perfis-do-usuario.dto';

export class UpdateUserDto extends PerfisDoUsuarioDto implements UpdateUserPayload {
  // Pode faltar, mas não ser nulo.
  @ValidateIf((_dto, valor) => valor !== undefined)
  @IsString()
  @MinLength(2)
  @MaxLength(NOME_PESSOA_MAX)
  readonly name?: string;
}
