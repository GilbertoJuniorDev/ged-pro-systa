/**
 * Fuso da instância: datas civis do acervo (ano do Protocolo, data do documento, início da
 * Fase, abertura e encerramento) seguem o calendário de quem usa o sistema, não o UTC do
 * servidor. Sem isso, 31/12 depois das 21h viraria o ano seguinte.
 */
export const FUSO_DA_INSTANCIA = 'America/Sao_Paulo';

// en-CA formata como AAAA-MM-DD.
const FORMATO_DATA_CIVIL = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO_DA_INSTANCIA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Data de hoje (AAAA-MM-DD) no fuso da instância. */
export function hojeNoFusoDaInstancia(agora: Date = new Date()): string {
  return FORMATO_DATA_CIVIL.format(agora);
}

/** Ano corrente no fuso da instância. */
export function anoNoFusoDaInstancia(agora: Date = new Date()): number {
  return Number(hojeNoFusoDaInstancia(agora).slice(0, 4));
}

const FORMATO_DATA_HORA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO_DA_INSTANCIA,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Instante no relógio da instância, "31/12/2026, às 22:05", em qualquer fuso do dispositivo. */
export function dataHoraNoFusoDaInstancia(instante: Date): string {
  const partes = Object.fromEntries(FORMATO_DATA_HORA.formatToParts(instante).map((p) => [p.type, p.value]));
  return `${partes.day}/${partes.month}/${partes.year}, às ${partes.hour}:${partes.minute}`;
}
