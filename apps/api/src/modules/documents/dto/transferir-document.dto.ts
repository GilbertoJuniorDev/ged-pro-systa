import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class TransferirDocumentDto {
  // Obrigatória só antes do fim do prazo da Fase Corrente; vai para a auditoria.
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'A justificativa deve ser um texto' })
  @MaxLength(1000, { message: 'A justificativa deve ter no máximo 1000 caracteres' })
  readonly justificativa?: string;
}
