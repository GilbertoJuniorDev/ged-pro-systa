import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsUUID, Max, Min, ValidateNested } from 'class-validator';
import { MAX_ITENS_POR_LOTE, TIPO_ITEM, type ItemRef, type TipoItem } from '@ged/types';
import { NoDepartamentoDto } from '../../../acesso/dto/no-departamento.dto';

export class ItemRefDto implements ItemRef {
  @IsIn(Object.values(TIPO_ITEM))
  readonly tipo!: TipoItem;

  @IsUUID()
  readonly id!: string;
}

/** De um a `MAX_ITENS_POR_LOTE` itens. */
export const LoteDeItens = () =>
  applyDecorators(
    IsArray(),
    ArrayMinSize(1, { message: 'Selecione ao menos um item' }),
    ArrayMaxSize(MAX_ITENS_POR_LOTE, { message: `Selecione no máximo ${MAX_ITENS_POR_LOTE} itens de cada vez` }),
    ValidateNested({ each: true }),
    Type(() => ItemRefDto),
  );

export class PaginaNoDepartamentoDto extends NoDepartamentoDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  readonly page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  readonly limit?: number;
}
