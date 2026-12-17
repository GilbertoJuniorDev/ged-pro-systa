import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

// Reabrir Dossiê ou Arquivo: o motivo é obrigatório e fica na auditoria.
export class ReabrirDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Informe o motivo da reabertura' })
  @IsNotEmpty({ message: 'Informe o motivo da reabertura' })
  @MaxLength(500, { message: 'O motivo da reabertura deve ter no máximo 500 caracteres' })
  readonly motivo!: string;
}
