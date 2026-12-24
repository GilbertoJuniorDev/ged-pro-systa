import { FILTRO_VALIDADE } from '@ged/types';
import type { FiltroValidade } from '@ged/types';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { dataCivil } from '../../common/datas/data-civil';

// Regra única da Validade: o Documento ainda vale no próprio dia do vencimento, no calendário
// de São Paulo, e sem Validade vale sempre. Lista, totais e o selo "Vencido" saem daqui;
// não compare `validade` com a data do banco (CURRENT_DATE) nem com a do navegador.

/** `validade` em 'AAAA-MM-DD', como as colunas `date` chegam do banco. */
export function estaVencido(validade: string | null, agora: Date = new Date()): boolean {
  return validade !== null && validade < hojeNoFusoDaInstancia(agora);
}

/** A mesma regra em SQL. Some `validadeSqlParams()` aos binds da consulta. */
export function validadeSqlFragment(filtro: FiltroValidade, documentAlias = 'document'): string {
  const coluna = `${documentAlias}.validade`;
  return filtro === FILTRO_VALIDADE.VENCIDOS
    ? `${coluna} < :hojeValidade`
    : `(${coluna} IS NULL OR ${coluna} >= :hojeValidade)`;
}

export function validadeSqlParams(agora: Date = new Date()): { readonly hojeValidade: string } {
  return { hojeValidade: hojeNoFusoDaInstancia(agora) };
}

/** Para gravar a coluna `date`: `new Date('AAAA-MM-DD')` gravaria a véspera no fuso do Brasil. */
export function validadeComoData(validade: string | null | undefined): Date | null {
  return validade ? dataCivil(validade.slice(0, 10)) : null;
}
