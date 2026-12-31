import { ArrayNotEmpty, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  NIVEL_ACESSO,
  type NivelAcesso,
  DOCUMENT_FASE,
  type DocumentFase,
} from '@ged/database';
import { FILTRO_VALIDADE, type FiltroValidade } from '@ged/types';
import { OmitType } from '@nestjs/swagger';
import { NoDepartamentoDto } from '../../acesso/dto/no-departamento.dto';
import { toBoolean } from '../../../common/transforms/to-boolean';
import { toList } from '../../../common/transforms/to-list';

export class QueryDocumentDto extends NoDepartamentoDto {
  // Traz também os documentos sem departamento que o usuário pode ver.
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  readonly incluirSemDepartamento?: boolean;

  // Sem os compartilhados com o departamento: a lista de Transferências.
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  readonly soDoDono?: boolean;

  @IsOptional()
  @IsUUID()
  readonly dossieId?: string;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  readonly semDossie?: boolean;

  @IsOptional()
  @IsUUID()
  readonly classeId?: string;

  @IsOptional()
  @IsIn(Object.values(DOCUMENT_FASE))
  readonly fase?: DocumentFase;

  // Só os aptos para transferência; como a Fase, só no GED.
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  readonly aptoTransferencia?: boolean;

  // Um nível, ou vários separados por vírgula (RESTRITO,SIGILOSO).
  @IsOptional()
  @Transform(toList)
  @ArrayNotEmpty()
  @IsIn(Object.values(NIVEL_ACESSO), { each: true })
  readonly nivelAcesso?: readonly NivelAcesso[];

  @IsOptional()
  @IsIn(Object.values(FILTRO_VALIDADE))
  readonly validade?: FiltroValidade;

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
export class QueryIndicadoresDto extends OmitType(QueryDocumentDto, ['page', 'limit'] as const) {}
