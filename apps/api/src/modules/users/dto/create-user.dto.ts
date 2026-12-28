import { IsDefined, IsEmail, IsString, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CreatePhysicalPersonDto } from '../../physical-person/dto/create-physical-person.dto';
import { PerfisDoUsuarioDto } from './perfis-do-usuario.dto';

export class CreateUserDto extends PerfisDoUsuarioDto {
  @IsString()
  @MinLength(2)
  readonly name!: string;

  @IsEmail()
  readonly email!: string;

  @IsString()
  @MinLength(8)
  readonly password!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => CreatePhysicalPersonDto)
  readonly pessoaFisica!: CreatePhysicalPersonDto;
}
