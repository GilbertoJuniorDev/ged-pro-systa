import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { NoDepartamentoDto } from '../../acesso/dto/no-departamento.dto';
import { toBoolean } from '../../../common/transforms/to-boolean';

export class QueryLixeiraDto extends NoDepartamentoDto {
  // Traz também os documentos sem departamento que o usuário pode alterar.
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
