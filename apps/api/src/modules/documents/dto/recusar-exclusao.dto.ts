import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RecusarExclusaoDto {
  // Motivo obrigatório: registrado na auditoria junto com o pedido recusado.
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Informe o motivo da recusa' })
  @IsNotEmpty({ message: 'Informe o motivo da recusa' })
  @MaxLength(500, { message: 'O motivo da recusa deve ter no máximo 500 caracteres' })
  readonly motivo!: string;
}
