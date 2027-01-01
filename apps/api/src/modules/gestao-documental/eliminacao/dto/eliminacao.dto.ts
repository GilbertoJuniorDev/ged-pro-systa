import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNotEmpty, IsString, MaxLength, ValidateNested } from 'class-validator';
import { MAX_ITENS_POR_LOTE, type ExecutarListagemInput, type MontarListagemInput, type RecusarListagemInput } from '@ged/types';
import { NoDepartamentoDto } from '../../../acesso/dto/no-departamento.dto';
import { ItemRefDto, LoteDeItens } from '../../itens/dto/item-ref.dto';

const semEspacosNasPontas = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? value.trim() : value);

export class MontarListagemDto extends NoDepartamentoDto implements MontarListagemInput {
  @LoteDeItens()
  readonly itens!: ItemRefDto[];
}

export class RecusarListagemDto implements RecusarListagemInput {
  @Transform(semEspacosNasPontas)
  @IsString({ message: 'Informe o motivo da recusa' })
  @IsNotEmpty({ message: 'Informe o motivo da recusa' })
  @MaxLength(1000, { message: 'O motivo da recusa deve ter no máximo 1000 caracteres' })
  readonly motivo!: string;
}

export class DescarteDto extends ItemRefDto {
  @Transform(semEspacosNasPontas)
  @IsString({ message: 'Informe o método de descarte de cada item físico' })
  @IsNotEmpty({ message: 'Informe o método de descarte de cada item físico' })
  @MaxLength(200, { message: 'O método de descarte deve ter no máximo 200 caracteres' })
  readonly metodo!: string;
}

export class ExecutarListagemDto implements ExecutarListagemInput {
  @Transform(semEspacosNasPontas)
  @IsString({ message: 'Digite o número da Listagem para confirmar' })
  @MaxLength(20)
  readonly confirmacao!: string;

  @IsArray()
  @ArrayMaxSize(MAX_ITENS_POR_LOTE)
  @ValidateNested({ each: true })
  @Type(() => DescarteDto)
  readonly descartes!: DescarteDto[];
}
