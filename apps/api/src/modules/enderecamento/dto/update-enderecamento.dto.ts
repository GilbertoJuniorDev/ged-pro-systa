import { IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

// O nível não muda: um nó de outro nível é outro local.
export class UpdateEnderecamentoDto {
  @IsOptional()
  @IsString()
  @Matches(/\S/, { message: 'Informe o nome do local' })
  @MaxLength(150)
  readonly nome?: string;

  // null = vira raiz.
  @IsOptional()
  @IsUUID()
  readonly paiId?: string | null;
}
