import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { toBoolean } from '../../../common/transforms/to-boolean';

export class QueryFilaDto {
  @IsOptional()
  @IsUUID()
  readonly departamentoId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  readonly search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly limit?: number;
}

export class QueryFilaDocumentosDto extends QueryFilaDto {
  // Com departamentoId: traz também os documentos sem departamento que o usuário pode ver.
  // Só aqui: todo Dossiê tem departamento.
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  readonly incluirSemDepartamento?: boolean;
}
