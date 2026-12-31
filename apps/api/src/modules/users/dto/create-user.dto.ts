import { IsDefined, IsEmail, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { NOME_PESSOA_MAX } from '@ged/types';
import { Type } from 'class-transformer';
import { CreatePhysicalPersonDto } from '../../physical-person/dto/create-physical-person.dto';
import { PerfisDoUsuarioDto } from './perfis-do-usuario.dto';

export class CreateUserDto extends PerfisDoUsuarioDto {
  @IsString()
  @MinLength(2)
  @MaxLength(NOME_PESSOA_MAX)
  readonly name!: string;

  @IsEmail()
  readonly email!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => CreatePhysicalPersonDto)
  readonly pessoaFisica!: CreatePhysicalPersonDto;
}
