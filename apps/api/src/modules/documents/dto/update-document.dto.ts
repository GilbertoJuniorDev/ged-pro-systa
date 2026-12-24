import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { NIVEL_ACESSO, type NivelAcesso } from '@ged/database';

export class UpdateDocumentDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  readonly nome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly descricao?: string | null;

  @IsOptional()
  @IsDateString()
  readonly validade?: string | null;

  @IsOptional()
  @IsIn(Object.values(NIVEL_ACESSO))
  readonly nivelAcesso?: NivelAcesso;

  // Só para documento ainda sem departamento (não classificado).
  @IsOptional()
  @IsUUID()
  readonly departamentoId?: string;

  @IsOptional()
  @IsUUID()
  readonly classeId?: string;

  @IsOptional()
  @IsUUID()
  readonly dossieId?: string | null;

  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  readonly destaque?: boolean;

  @IsOptional()
  @IsBoolean()
  readonly exigeCadastro?: boolean;

  @IsOptional()
  @IsUUID('all', { each: true })
  readonly accessDepartamentoIds?: string[];

  @IsOptional()
  @IsUUID('all', { each: true })
  readonly accessUserIds?: string[];
}
