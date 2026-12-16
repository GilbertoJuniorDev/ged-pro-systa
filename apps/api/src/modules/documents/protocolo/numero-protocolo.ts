// Número de protocolo do Documento: AAAA/NNNNNN, sequencial na instância e reiniciado a
// cada ano. A sequência vem do ProtocoloRepository (atômica sob concorrência); aqui só o
// formato e o ano de referência.

const DIGITOS_SEQUENCIA = 6;
const SEQUENCIA_MAXIMA = 10 ** DIGITOS_SEQUENCIA - 1;

export function formatarNumeroProtocolo(ano: number, sequencia: number): string {
  if (!Number.isInteger(sequencia) || sequencia < 1 || sequencia > SEQUENCIA_MAXIMA) {
    throw new RangeError(`Sequência de protocolo fora do formato AAAA/NNNNNN: ${sequencia}`);
  }
  return `${ano}/${String(sequencia).padStart(DIGITOS_SEQUENCIA, '0')}`;
}

// Ano em UTC — o mesmo critério do backfill (EXTRACT(YEAR FROM created_at)).
export function anoDoProtocolo(protocoladoEm: Date): number {
  return protocoladoEm.getUTCFullYear();
}
