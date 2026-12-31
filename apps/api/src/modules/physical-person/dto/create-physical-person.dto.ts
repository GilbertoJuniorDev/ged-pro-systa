import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { NOME_PESSOA_MAX } from '@ged/types';
import { IsCpf, cpfOuNulo } from '../../../common/validators/cpf-cnpj';

export class CreatePhysicalPersonDto {
  @IsString()
  @MinLength(2)
  @MaxLength(NOME_PESSOA_MAX)
  readonly nome!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(NOME_PESSOA_MAX)
  readonly sobrenome!: string;

  @IsOptional()
  @Transform(cpfOuNulo)
  @IsCpf()
  readonly cpf?: string | null;
}
