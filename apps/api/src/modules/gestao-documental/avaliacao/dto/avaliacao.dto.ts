import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import {
  ABA_AVALIACAO,
  DECISAO_AVALIACAO,
  type AbaAvaliacao,
  type AvaliarInput,
  type DecisaoAvaliacao,
  type EnviarParaAvaliacaoInput,
} from '@ged/types';
import { ItemRefDto, LoteDeItens, PaginaNoDepartamentoDto } from '../../itens/dto/item-ref.dto';

export class QueryAvaliacaoDto extends PaginaNoDepartamentoDto {
  @IsIn(Object.values(ABA_AVALIACAO))
  readonly aba!: AbaAvaliacao;
}

export class AvaliarDto implements AvaliarInput {
  @LoteDeItens()
  readonly itens!: ItemRefDto[];

  @IsIn(Object.values(DECISAO_AVALIACAO))
  readonly decisao!: DecisaoAvaliacao;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly justificativa?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Informe a data no formato AAAA-MM-DD' })
  readonly prorrogadoAte?: string;
}

export class EnviarParaAvaliacaoDto implements EnviarParaAvaliacaoInput {
  @IsUUID()
  readonly documentId!: string;

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1, { message: 'Informe o motivo do envio' })
  @MaxLength(500)
  readonly motivo!: string;
}
