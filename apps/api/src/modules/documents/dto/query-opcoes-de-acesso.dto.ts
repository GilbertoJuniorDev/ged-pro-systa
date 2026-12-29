import { IsOptional, IsUUID } from 'class-validator';

export class QueryOpcoesDeAcessoDto {
  // O do Documento; sem ele, um Documento sem departamento.
  @IsOptional()
  @IsUUID()
  readonly departamentoId?: string;
}
