import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { SeVeio } from '../../../common/validators/se-veio';
import { NIVEL_ACESSO, type NivelAcesso } from '@ged/database';
import type { Fundamento } from '@ged/types';
import { DepartamentosAdicionais, type DepartamentoAdicionalPedidoDto } from '../../acesso/dto/departamento-adicional.dto';
import { CampoFundamento, CampoFundamentoTexto } from './fundamento.dto';

export class UpdateDocumentDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  readonly nome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly descricao?: string | null;

  @IsOptional()
  @IsDateString()
  readonly validade?: string | null;

  @IsOptional()
  @IsIn(Object.values(NIVEL_ACESSO))
  readonly nivelAcesso?: NivelAcesso;

  // Ver `resolverFundamento`: quando é obrigatório e quando leva texto.
  @CampoFundamento()
  readonly fundamento?: Fundamento;

  @CampoFundamentoTexto()
  readonly fundamentoTexto?: string;

  // Muda o documento de departamento, ou lhe dá o primeiro; não o deixa sem nenhum.
  @SeVeio()
  @IsUUID()
  readonly departamentoId?: string;

  @IsOptional()
  @IsUUID()
  readonly classeId?: string;

  @IsOptional()
  @IsUUID()
  readonly dossieId?: string | null;

  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  readonly destaque?: boolean;

  @IsOptional()
  @IsBoolean()
  readonly exigeCadastro?: boolean;

  @DepartamentosAdicionais()
  readonly departamentosAdicionais?: DepartamentoAdicionalPedidoDto[];

  @IsOptional()
  @IsUUID('all', { each: true })
  readonly accessUserIds?: string[];
}
