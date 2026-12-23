import type { DestinacaoFinal, EventoInicio, UnidadePrazo } from '@ged/database';

export class TemporalidadeResponseDto {
  readonly id!: string;
  readonly classeId!: string;
  readonly versao!: number;
  readonly prazoCorrente!: number;
  readonly prazoIntermediario!: number;
  readonly unidade!: UnidadePrazo;
  readonly eventoInicio!: EventoInicio;
  readonly destinacao!: DestinacaoFinal;
  readonly baseLegal!: string | null;
  readonly observacao!: string | null;
  readonly vigenteDesde!: string;
  readonly criadoPor!: string | null;
  readonly publicadaPor?: string | null;
  readonly createdAt!: Date;

  constructor(partial: TemporalidadeResponseDto) {
    Object.assign(this, partial);
  }
}
