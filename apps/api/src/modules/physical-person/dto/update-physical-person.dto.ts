import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { NOME_PESSOA_MAX } from '@ged/types';
import { IsCpf, cpfOuNulo } from '../../../common/validators/cpf-cnpj';

export class UpdatePhysicalPersonDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(NOME_PESSOA_MAX)
  readonly nome?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(NOME_PESSOA_MAX)
  readonly sobrenome?: string;

  // Ausente mantém o CPF; vazio ou nulo o retira.
  @IsOptional()
  @Transform(cpfOuNulo)
  @IsCpf()
  readonly cpf?: string | null;
}
