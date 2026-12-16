import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { NIVEL_ACESSO, type NivelAcesso } from '@ged/database';

export class CreateDossieDto {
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

  @IsUUID()
  readonly departamentoId!: string;

  @IsOptional()
  @IsUUID()
  readonly arquivoId?: string | null;

  // Classe folha do Plano de Classificação, disponível ao departamento do Dossiê.
  @IsOptional()
  @IsUUID()
  readonly classeId?: string;
  @IsOptional()
  @IsIn(Object.values(NIVEL_ACESSO))
  readonly nivelAcesso?: NivelAcesso;
}
