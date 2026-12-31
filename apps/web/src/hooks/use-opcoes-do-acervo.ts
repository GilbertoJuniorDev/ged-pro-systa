'use client';

import { useState } from 'react';
import { tituloDoArquivo } from '@/lib/arquivos';
import type { ArquivoDto, ArquivoQuery, DossieDto, DossieQuery } from '@/types';
import { useArquivo, useArquivos } from './use-arquivos';
import type { NoDepartamento } from './no-departamento-ativo';
import { useDebouncedValue } from './use-debounced-value';
import { useDossie, useDossies } from './use-dossies';

interface Opcao {
  readonly value: string;
  readonly label: string;
}

/** O que um campo de escolha (`Combobox`, `FilterSelect`) recebe. */
export interface OpcoesComBusca {
  readonly options: readonly Opcao[];
  /** Busca no servidor: a lista pode passar de 100. */
  readonly onSearch: (busca: string) => void;
}

// O escolhido pode estar fora das opções: veio do endereço, está encerrado ou a busca não o trouxe.
const falta = (options: readonly Opcao[], value: string) =>
  value !== '' && !options.some((option) => option.value === value);

function useBusca() {
  const [busca, setBusca] = useState('');
  return [useDebouncedValue(busca, 300) || undefined, setBusca] as const;
}

interface OpcoesDeArquivo {
  readonly query: NoDepartamento<Omit<ArquivoQuery, 'search' | 'page' | 'limit'>>;
  /** O escolhido, ou vazio. */
  readonly value: string;
  readonly aceita?: (arquivo: ArquivoDto) => boolean;
  /** No lugar do nome de um escolhido que a pessoa não pode abrir. */
  readonly semNome: string;
}

/** Arquivos para escolher, sempre com o escolhido entre eles. */
export function useOpcoesDeArquivo({ query, value, aceita = () => true, semNome }: OpcoesDeArquivo): OpcoesComBusca {
  const [search, onSearch] = useBusca();
  const { data } = useArquivos({ ...query, search, limit: 100 });
  const options = (data?.data ?? []).filter(aceita).map((a) => ({ value: a.id, label: tituloDoArquivo(a) }));

  const foraDaLista = falta(options, value);
  const { data: escolhido, isError } = useArquivo(foraDaLista ? value : undefined);
  if (foraDaLista) {
    options.unshift({ value, label: escolhido ? tituloDoArquivo(escolhido) : isError ? semNome : 'Carregando…' });
  }
  return { options, onSearch };
}

interface OpcoesDeDossie {
  readonly query: NoDepartamento<Omit<DossieQuery, 'search' | 'page' | 'limit'>>;
  /** O escolhido, ou vazio. */
  readonly value: string;
  readonly enabled?: boolean;
}

interface OpcoesDeDossieComBusca extends OpcoesComBusca {
  /** A pessoa não vê o Dossiê escolhido. */
  readonly semAcesso: boolean;
}

/** Dossiês para escolher, sempre com o escolhido entre eles. */
export function useOpcoesDeDossie({ query, value, enabled = true }: OpcoesDeDossie): OpcoesDeDossieComBusca {
  const [search, onSearch] = useBusca();
  const { data } = useDossies({ ...query, search, limit: 100 }, { enabled });
  const options = (data?.data ?? []).map((d: DossieDto) => ({ value: d.id, label: d.nome }));

  const foraDaLista = falta(options, value);
  const { data: escolhido, isError } = useDossie(foraDaLista ? value : undefined);
  if (foraDaLista) {
    options.unshift({ value, label: escolhido?.nome ?? (isError ? 'Dossiê a que você não tem acesso' : 'Carregando…') });
  }
  return { options, onSearch, semAcesso: foraDaLista && isError };
}
