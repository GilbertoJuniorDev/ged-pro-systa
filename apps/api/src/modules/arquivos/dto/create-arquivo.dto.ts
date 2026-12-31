import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  NIVEL_ACESSO,
  SUPORTE_ARQUIVO,
  type NivelAcesso,
  type SuporteArquivo,
} from '@ged/database';
import { NoDepartamentoDto } from '../../acesso/dto/no-departamento.dto';
import { DepartamentosAdicionais, type DepartamentoAdicionalPedidoDto } from '../../acesso/dto/departamento-adicional.dto';

export class CreateArquivoDto extends NoDepartamentoDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  readonly nome!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly descricao?: string | null;

  // Local do Endereçamento onde o Arquivo está guardado (null = sem local).
  @IsOptional()
  @IsUUID()
  readonly enderecamentoId?: string | null;

  @IsOptional()
  @IsIn(Object.values(SUPORTE_ARQUIVO))
  readonly suporte?: SuporteArquivo;

  @IsOptional()
  @IsUUID()
  readonly responsavelId?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  readonly dataAbertura?: string;

  @DepartamentosAdicionais()
  readonly departamentosAdicionais?: DepartamentoAdicionalPedidoDto[];

  @IsOptional()
  @IsIn(Object.values(NIVEL_ACESSO))
  readonly nivelAcesso?: NivelAcesso;
}
