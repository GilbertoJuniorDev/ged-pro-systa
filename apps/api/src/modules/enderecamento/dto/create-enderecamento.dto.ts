import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { NIVEL_ENDERECAMENTO, type NivelEnderecamento } from '@ged/database';

export class CreateEnderecamentoDto {
  @IsIn(Object.values(NIVEL_ENDERECAMENTO))
  readonly nivel!: NivelEnderecamento;

  @IsString()
  @Matches(/\S/, { message: 'Informe o nome do local' })
  @MaxLength(150)
  readonly nome!: string;

  @IsOptional()
  @IsUUID()
  readonly paiId?: string | null;
}
