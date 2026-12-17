import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ExcluirDocumentDto {
  // Motivo obrigatório: fica no Documento enquanto estiver na Lixeira e na auditoria.
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Informe o motivo da exclusão' })
  @IsNotEmpty({ message: 'Informe o motivo da exclusão' })
  @MaxLength(500, { message: 'O motivo da exclusão deve ter no máximo 500 caracteres' })
  readonly motivo!: string;
}
