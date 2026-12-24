import type { DestinacaoFinal, EventoInicio, UnidadePrazo } from '@ged/database';

export interface TemporalidadeRecord {
  readonly id: string;
  readonly classeId: string;
  readonly versao: number;
  readonly prazoCorrente: number;
  readonly prazoIntermediario: number;
  readonly unidade: UnidadePrazo;
  readonly eventoInicio: EventoInicio;
  readonly destinacao: DestinacaoFinal;
  readonly baseLegal: string | null;
  readonly observacao: string | null;
  // 'YYYY-MM-DD'
  readonly vigenteDesde: string;
  readonly criadoPor: string | null;
  // Nome de quem publicou; só vem no histórico.
  readonly publicadaPor?: string | null;
  readonly createdAt: Date;
}

export interface CreateTemporalidadeData {
  readonly classeId: string;
  readonly prazoCorrente: number;
  readonly prazoIntermediario: number;
  readonly unidade: UnidadePrazo;
  readonly eventoInicio: EventoInicio;
  readonly destinacao: DestinacaoFinal;
  readonly baseLegal?: string | null;
  readonly observacao?: string | null;
  readonly vigenteDesde: string;
  readonly criadoPor: string | null;
}

export interface ITemporalidadeRepository {
  // Histórico completo da Classe, da versão mais nova para a mais antiga.
  findByClasse(classeId: string): Promise<TemporalidadeRecord[]>;
  // A versão vigente (a última publicada) de cada Classe que tem Temporalidade.
  findVigentes(): Promise<TemporalidadeRecord[]>;
  countByClasse(classeId: string): Promise<number>;
  // Grava uma nova versão (última + 1). Versões anteriores nunca são alteradas.
  publish(data: CreateTemporalidadeData): Promise<TemporalidadeRecord>;
}
