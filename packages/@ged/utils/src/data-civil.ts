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
