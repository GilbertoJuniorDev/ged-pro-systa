import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { IsSiglaDepartamento } from './sigla';

export class CreateDepartmentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  readonly nome!: string;

  @IsSiglaDepartamento()
  readonly sigla!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly descricao?: string | null;
}
