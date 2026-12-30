import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class UpdateClasseDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  readonly codigo?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  readonly nome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly descricao?: string | null;

  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;

  // `null` torna a Classe raiz.
  @IsOptional()
  @IsUUID()
  readonly classeMaeId?: string | null;

  // Substitui a restrição; [] = vale para todos os departamentos.
  @ValidateIf((_dto, valor) => valor !== undefined)
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  readonly departamentoIds?: string[];
}
