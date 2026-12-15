import { IsDateString, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import {
  DESTINACAO_FINAL,
  EVENTO_INICIO,
  UNIDADE_PRAZO,
  type DestinacaoFinal,
  type EventoInicio,
  type UnidadePrazo,
} from '@ged/database';

export class PublishTemporalidadeDto {
  @IsInt()
  @Min(0)
  @Max(1200)
  readonly prazoCorrente!: number;

  @IsInt()
  @Min(0)
  @Max(1200)
  readonly prazoIntermediario!: number;

  @IsIn(Object.values(UNIDADE_PRAZO))
  readonly unidade!: UnidadePrazo;

  @IsIn(Object.values(EVENTO_INICIO))
  readonly eventoInicio!: EventoInicio;

  @IsIn(Object.values(DESTINACAO_FINAL))
  readonly destinacao!: DestinacaoFinal;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  readonly baseLegal?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  readonly observacao?: string | null;

  // 'YYYY-MM-DD'; ausente = hoje.
  @IsOptional()
  @IsDateString({ strict: true })
  readonly vigenteDesde?: string;
}
