import { ArrayMaxSize, IsArray, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import { MAX_ITENS_POR_LOTE, type ItemNaoClassificado } from '@ged/types';

export class ClassificarDocumentosDto {
  // Classe folha aplicada a todos os itens do lote.
  @IsUUID()
  readonly classeId!: string;

  @ValidateIf((_dto, valor) => valor !== undefined)
  @IsArray()
  @ArrayMaxSize(MAX_ITENS_POR_LOTE)
  @IsUUID('all', { each: true })
  readonly dossieIds?: string[];

  @ValidateIf((_dto, valor) => valor !== undefined)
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
  // Os que ficaram de fora, com o motivo.
  readonly itensNaoClassificados!: readonly ItemNaoClassificado[];

  constructor(partial: ClassificacaoEmLoteResponseDto) {
    this.dossiesClassificados = partial.dossiesClassificados;
    this.documentosClassificados = partial.documentosClassificados;
    this.itensNaoClassificados = partial.itensNaoClassificados;
  }
}
