import { ArrayNotEmpty, IsIn, IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { OmitType, PartialType, PickType } from '@nestjs/swagger';
import { ARQUIVO_STATUS, NIVEL_ACESSO, type ArquivoStatus, type NivelAcesso } from '@ged/database';
import { NoDepartamentoDto } from '../../acesso/dto/no-departamento.dto';
import { toList } from '../../../common/transforms/to-list';

export class QueryArquivoDto extends NoDepartamentoDto {
  // Arquivos guardados neste local do Endereçamento ou em qualquer sublocal.
  @IsOptional()
  @IsUUID()
  readonly enderecamentoId?: string;

  @IsOptional()
  @IsIn(Object.values(ARQUIVO_STATUS))
  readonly status?: ArquivoStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  readonly ano?: number;

  // Um nível, ou vários separados por vírgula (RESTRITO,SIGILOSO).
  @IsOptional()
  @Transform(toList)
  @ArrayNotEmpty()
  @IsIn(Object.values(NIVEL_ACESSO), { each: true })
  readonly nivelAcesso?: readonly NivelAcesso[];

  @IsOptional()
  @IsString()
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
export class QueryIndicadoresArquivoDto extends OmitType(QueryArquivoDto, ['page', 'limit'] as const) {}

// Departamento em que `dossiesCount` é contado; não restringe quem abre o Arquivo.
export class QueryDetalheArquivoDto extends PartialType(NoDepartamentoDto) {}

// Do local inteiro, sem departamento.
export class QueryArquivosNoLocalDto extends PickType(QueryArquivoDto, ['page', 'limit'] as const) {}
