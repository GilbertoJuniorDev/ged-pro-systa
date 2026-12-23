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

/** De quando o prazo da Fase Corrente começa a contar. */
export const EVENTO_INICIO_A_PARTIR: Record<EventoInicio, string> = {
  [EVENTO_INICIO.ENCERRAMENTO_DOSSIE]: 'a partir do encerramento do Dossiê',
  [EVENTO_INICIO.DATA_DOCUMENTO]: 'a partir da data do documento',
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

// Campo de texto opcional do formulário: vazio vira `null` na API.
export function vazioParaNull(valor: string | undefined): string | null {
  return valor === undefined || valor === '' ? null : valor;
}
