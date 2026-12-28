import { Transform } from 'class-transformer';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { IsCpf, cpfOuNulo } from '../../../common/validators/cpf-cnpj';

export class CreatePhysicalPersonDto {
  @IsString()
  @MinLength(2)
  readonly nome!: string;

  @IsString()
  @MinLength(2)
  readonly sobrenome!: string;

  @IsOptional()
  @Transform(cpfOuNulo)
  @IsCpf()
  readonly cpf?: string | null;
}
