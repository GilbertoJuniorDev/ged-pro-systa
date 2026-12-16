import { ArrayMaxSize, IsArray, IsOptional, IsUUID } from 'class-validator';

export const MAX_ITENS_POR_LOTE = 200;

export class ClassificarDocumentosDto {
  // Classe folha aplicada a todos os itens do lote.
  @IsUUID()
  readonly classeId!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ITENS_POR_LOTE)
  @IsUUID('all', { each: true })
  readonly dossieIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ITENS_POR_LOTE)
  @IsUUID('all', { each: true })
  readonly documentIds?: string[];

  // Adotado só por Documentos ainda sem departamento (Protocolados "só repositório").
  @IsOptional()
  @IsUUID()
  readonly departamentoId?: string;
}

export class ClassificacaoEmLoteResponseDto {
  readonly dossiesClassificados!: number;
  readonly documentosClassificados!: number;

  constructor(partial: ClassificacaoEmLoteResponseDto) {
    this.dossiesClassificados = partial.dossiesClassificados;
    this.documentosClassificados = partial.documentosClassificados;
  }
}
