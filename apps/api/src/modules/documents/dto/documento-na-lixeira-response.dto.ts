import type { NivelAcesso } from '@ged/database';

// Item da Lixeira: o suficiente para identificar o Documento, saber quem excluiu, por quê
// e até quando ele pode ser restaurado.
export class DocumentoNaLixeiraResponseDto {
  readonly id!: string;
  readonly nome!: string;
  readonly numeroProtocolo!: string;
  readonly arquivoNome!: string;
  readonly departamentoId!: string | null;
  readonly nivelAcesso!: NivelAcesso;
  readonly excluidoEm!: Date;
  readonly motivoExclusao!: string;
  readonly excluidoPor!: string | null;
  // Data da purga definitiva (excluidoEm + 30 dias).
  readonly purgaEm!: Date;

  constructor(partial: DocumentoNaLixeiraResponseDto) {
    Object.assign(this, partial);
  }
}
