import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { OmitType } from '@nestjs/swagger';
import { DOSSIE_STATUS, type DossieStatus } from '@ged/database';
import { NoDepartamentoDto } from '../../acesso/dto/no-departamento.dto';
import { toBoolean } from '../../../common/transforms/to-boolean';

export class QueryDossieDto extends NoDepartamentoDto {
  @IsOptional()
  @IsUUID()
  readonly arquivoId?: string;

  @IsOptional()
  @IsUUID()
  readonly classeId?: string;

  @IsOptional()
  @IsIn(Object.values(DOSSIE_STATUS))
  readonly status?: DossieStatus;

  // Só Dossiês com Classe.
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  readonly comClasse?: boolean;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  readonly semArquivo?: boolean;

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

// Os mesmos filtros da lista, sem página: os totais são de todas.
export class QueryIndicadoresDossieDto extends OmitType(QueryDossieDto, ['page', 'limit'] as const) {}
