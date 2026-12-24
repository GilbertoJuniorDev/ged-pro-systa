import { IsOptional, IsUUID } from 'class-validator';

export class QueryClasseDto {
  // Restringe às Classes utilizáveis pelo departamento (sem restrição ou restritas a ele).
  @IsOptional()
  @IsUUID()
  readonly departamentoId?: string;
}
