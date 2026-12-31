import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import type { ConfiguracaoDaAvaliacao, MembroDaComissao } from '@ged/types';

const semEspacosNasPontas = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? value.trim() : value);

export class MembroDaComissaoDto implements MembroDaComissao {
  @Transform(semEspacosNasPontas)
  @IsString()
  @MinLength(1, { message: 'Informe o nome de cada membro da Comissão' })
  @MaxLength(150)
  readonly nome!: string;

  @Transform(semEspacosNasPontas)
  @IsString()
  @MinLength(1, { message: 'Informe o cargo de cada membro da Comissão' })
  @MaxLength(150)
  readonly cargo!: string;
}

export class ConfiguracaoDaAvaliacaoDto implements ConfiguracaoDaAvaliacao {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => MembroDaComissaoDto)
  readonly comissao!: MembroDaComissaoDto[];

  @IsBoolean()
  readonly editalObrigatorio!: boolean;

  @IsInt({ message: 'O prazo do Edital deve ser um número inteiro de dias' })
  @Min(1, { message: 'O prazo do Edital deve ser de pelo menos 1 dia' })
  @Max(365, { message: 'O prazo do Edital deve ser de no máximo 365 dias' })
  readonly editalPrazoDias!: number;
}
