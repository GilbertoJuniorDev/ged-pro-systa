import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { toBoolean } from '../../../common/transforms/to-boolean';

export class QueryLixeiraDto {
  @IsOptional()
  @IsUUID()
  readonly departamentoId?: string;

  // Com departamentoId: traz também os documentos sem departamento que o usuário pode alterar.
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  readonly incluirSemDepartamento?: boolean;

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
