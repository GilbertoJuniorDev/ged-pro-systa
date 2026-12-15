import type { DestinacaoFinal, EventoInicio, UnidadePrazo } from '@/types';
import { DESTINACAO_FINAL, EVENTO_INICIO, UNIDADE_PRAZO } from '@/types';

export const UNIDADE_OPTIONS = [
  { value: UNIDADE_PRAZO.MESES, label: 'Meses' },
  { value: UNIDADE_PRAZO.ANOS, label: 'Anos' },
] as const;

export const EVENTO_INICIO_LABEL: Record<EventoInicio, string> = {
  [EVENTO_INICIO.ENCERRAMENTO_DOSSIE]: 'Encerramento do dossiê',
  [EVENTO_INICIO.DATA_DOCUMENTO]: 'Data do documento',
};

export const DESTINACAO_LABEL: Record<DestinacaoFinal, string> = {
  [DESTINACAO_FINAL.GUARDA_PERMANENTE]: 'Guarda permanente',
  [DESTINACAO_FINAL.ELIMINACAO]: 'Eliminação',
};

export function formatarPrazo(valor: number, unidade: UnidadePrazo): string {
  if (unidade === UNIDADE_PRAZO.ANOS) {
    return `${valor} ${valor === 1 ? 'ano' : 'anos'}`;
  }
  return `${valor} ${valor === 1 ? 'mês' : 'meses'}`;
}

// 'YYYY-MM-DD' → 'DD/MM/AAAA', sem passar por Date (evita deslocamento de fuso).
export function formatarData(ymd: string): string {
  const [ano, mes, dia] = ymd.split('-');
  return `${dia}/${mes}/${ano}`;
}

// Campo de texto opcional do formulário: vazio vira `null` na API.
export function vazioParaNull(valor: string | undefined): string | null {
  return valor === undefined || valor === '' ? null : valor;
}
