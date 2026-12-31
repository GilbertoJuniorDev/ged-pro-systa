import { IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { SeVeio } from '../../../common/validators/se-veio';

// O nível não muda: um nó de outro nível é outro local.
export class UpdateEnderecamentoDto {
  @SeVeio()
  @IsString()
  @Matches(/\S/, { message: 'Informe o nome do local' })
  @MaxLength(150)
  readonly nome?: string;

  // null = vira raiz.
  @IsOptional()
  @IsUUID()
  readonly paiId?: string | null;
}
