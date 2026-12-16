import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { NIVEL_ACESSO, type NivelAcesso } from '@ged/database';
import { IsCpfOuCnpj, emptyToNull, somenteDigitos } from '../../../common/validators/cpf-cnpj';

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

  // Interessado: nome, com CPF/CNPJ opcional (só dígitos; o CPF/CNPJ exige o nome).
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  readonly interessadoNome?: string | null;

  @IsOptional()
  @Transform(somenteDigitos)
  @IsCpfOuCnpj()
  readonly interessadoDocumento?: string | null;
}
