import { IsOptional, IsString, MinLength } from 'class-validator';
import type { UpdateUserPayload } from '@ged/types';
import { PerfisDoUsuarioDto } from './perfis-do-usuario.dto';

export class UpdateUserDto extends PerfisDoUsuarioDto implements UpdateUserPayload {
  @IsOptional()
  @IsString()
  @MinLength(2)
  readonly name?: string;
}
