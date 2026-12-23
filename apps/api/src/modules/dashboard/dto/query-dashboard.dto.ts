import { IsOptional, IsUUID } from 'class-validator';

export class QueryDashboardDto {
  // Ausente = tudo o que o usuário vê.
  @IsOptional()
  @IsUUID()
  readonly departamentoId?: string;
}
