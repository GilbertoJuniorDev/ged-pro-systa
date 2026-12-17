// Número de protocolo do Documento: AAAA/NNNNNN, sequencial na instância e reiniciado a
// cada ano. A sequência vem do ProtocoloRepository (atômica sob concorrência); aqui só o
// formato e o ano de referência.

import { anoNoFusoDaInstancia } from '@ged/utils';

const DIGITOS_SEQUENCIA = 6;
const SEQUENCIA_MAXIMA = 10 ** DIGITOS_SEQUENCIA - 1;

export function formatarNumeroProtocolo(ano: number, sequencia: number): string {
  if (!Number.isInteger(sequencia) || sequencia < 1 || sequencia > SEQUENCIA_MAXIMA) {
    throw new RangeError(`Sequência de protocolo fora do formato AAAA/NNNNNN: ${sequencia}`);
  }
  return `${ano}/${String(sequencia).padStart(DIGITOS_SEQUENCIA, '0')}`;
}

// Ano no fuso da instância: protocolado em 31/12 à noite ainda é do ano que termina.
// (O backfill dos documentos antigos usou o ano UTC de created_at; não é refeito.)
export function anoDoProtocolo(protocoladoEm: Date): number {
  return anoNoFusoDaInstancia(protocoladoEm);
}
