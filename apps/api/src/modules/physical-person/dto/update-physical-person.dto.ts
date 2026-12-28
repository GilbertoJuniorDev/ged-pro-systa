import { Transform } from 'class-transformer';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { IsCpf, cpfOuNulo } from '../../../common/validators/cpf-cnpj';

export class UpdatePhysicalPersonDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  readonly nome?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  readonly sobrenome?: string;

  // Ausente mantém o CPF; vazio ou nulo o retira.
  @IsOptional()
  @Transform(cpfOuNulo)
  @IsCpf()
  readonly cpf?: string | null;
}
