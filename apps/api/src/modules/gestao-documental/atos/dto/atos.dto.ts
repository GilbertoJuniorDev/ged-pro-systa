import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { TIPO_ATO, type RegistrarAtoInput, type TipoAto } from '@ged/types';
import { toBoolean } from '../../../../common/transforms/to-boolean';
import { NoDepartamentoDto } from '../../../acesso/dto/no-departamento.dto';
import { ItemRefDto, LoteDeItens, PaginaNoDepartamentoDto } from '../../itens/dto/item-ref.dto';

export class QueryAtosDto extends PaginaNoDepartamentoDto {
  @IsIn(Object.values(TIPO_ATO))
  readonly tipo!: TipoAto;
}

export class QueryItensDoAtoDto extends QueryAtosDto {
  @IsOptional()
  @IsUUID()
  readonly classeId?: string;

  /** Só os que já cumpriram o prazo da Fase Corrente. */
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  readonly aptos?: boolean;
}

export class RegistrarAtoDto extends NoDepartamentoDto implements RegistrarAtoInput {
  @IsIn(Object.values(TIPO_ATO))
  readonly tipo!: TipoAto;

  @LoteDeItens()
  readonly itens!: ItemRefDto[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly justificativa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly novaLocalizacao?: string;
}
