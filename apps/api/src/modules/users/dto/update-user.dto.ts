import { IsString, MinLength, ValidateIf } from 'class-validator';
import type { UpdateUserPayload } from '@ged/types';
import { PerfisDoUsuarioDto } from './perfis-do-usuario.dto';

export class UpdateUserDto extends PerfisDoUsuarioDto implements UpdateUserPayload {
  // Pode faltar, mas não ser nulo.
  @ValidateIf((_dto, valor) => valor !== undefined)
  @IsString()
  @MinLength(2)
  readonly name?: string;
}
