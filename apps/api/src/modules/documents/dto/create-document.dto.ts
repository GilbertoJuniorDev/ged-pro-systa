import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { Transform } from 'class-transformer';
import {
  NIVEL_ACESSO,
  ORIGEM_DOCUMENTO,
  type NivelAcesso,
  type OrigemDocumento,
} from '@ged/database';
import type { Fundamento } from '@ged/types';
import { DepartamentosAdicionais, type DepartamentoAdicionalPedidoDto } from '../../acesso/dto/departamento-adicional.dto';
import { NoDepartamentoDto } from '../../acesso/dto/no-departamento.dto';
import { CampoFundamento, CampoFundamentoTexto } from './fundamento.dto';
import { toBoolean } from '../../../common/transforms/to-boolean';
import { emptyToUndefined } from '../../../common/transforms/empty-to-undefined';
import { IsCpfOuCnpj, somenteDigitos } from '../../../common/validators/cpf-cnpj';

export class CreateDocumentDto extends NoDepartamentoDto {
  // Gerado por quem envia e repetido ao tentar de novo: o mesmo envio registra um Documento só.
  // O id do Documento sai dele e de quem envia (ver idDoEnvio).
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID()
  readonly envioId?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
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

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID()
  readonly classeId?: string;

  @IsOptional()
  @IsUUID()
  readonly dossieId?: string | null;

  @DepartamentosAdicionais()
  readonly departamentosAdicionais?: DepartamentoAdicionalPedidoDto[];

  @IsOptional()
  @IsUUID('all', { each: true })
  readonly accessUserIds?: string[];

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  readonly destaque?: boolean;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  readonly exigeCadastro?: boolean;

  // Data do documento, distinta da data do Protocolo; sem ela vale o dia do Protocolo.
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString({ strict: true })
  readonly dataDocumento?: string;

  // Obrigatória em todo novo Documento.
  @IsIn(Object.values(ORIGEM_DOCUMENTO), { message: 'Informe a origem: nato-digital ou digitalizado' })
  readonly origem!: OrigemDocumento;

  // Obrigatório em todo novo Documento: escolhido da lista cadastrada (Tipos documentais).
  @IsUUID('all', { message: 'Informe o Tipo documental' })
  readonly tipoDocumentalId!: string;

  // Interessado: nome, com CPF/CNPJ opcional (o documento exige o nome).
  @ValidateIf((dto: CreateDocumentDto) => dto.interessadoNome !== undefined || dto.interessadoDocumento !== undefined)
  @Transform(emptyToUndefined)
  @IsString({ message: 'Informe o nome do Interessado' })
  @MinLength(2)
  @MaxLength(200)
  readonly interessadoNome?: string;

  @IsOptional()
  @Transform(somenteDigitos)
  @IsCpfOuCnpj()
  readonly interessadoDocumento?: string;
}
