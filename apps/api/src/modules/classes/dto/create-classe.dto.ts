import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateClasseDto {
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  readonly codigo!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(150)
  readonly nome!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly descricao?: string | null;

  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;

  @IsOptional()
  @IsUUID()
  readonly classeMaeId?: string | null;

  // Vazio ou ausente = a Classe vale para todos os departamentos.
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  readonly departamentoIds?: string[];
}
