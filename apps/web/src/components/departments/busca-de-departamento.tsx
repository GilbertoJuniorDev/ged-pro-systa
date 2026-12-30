'use client';

import { useState } from 'react';
import type { DepartamentoDoUsuarioDto } from '@ged/types';
import { SearchInput } from '@/components/ui/search-input';
import { cn, normalizeText } from '@/lib/utils';

/** Acima disso, achar um departamento com os olhos fica lento: aparece a busca. */
export const MAX_WITHOUT_SEARCH = 8;

/** A busca de quem escolhe um departamento, por nome ou sigla: a mesma na seleção e na Tarja. */
export function useBuscaDeDepartamento<T extends Pick<DepartamentoDoUsuarioDto, 'nome' | 'sigla'>>(
  departamentos: readonly T[],
) {
  const [busca, setBusca] = useState('');
  const temBusca = departamentos.length > MAX_WITHOUT_SEARCH;
  const termo = temBusca ? normalizeText(busca).trim() : '';
  const encontrados = departamentos.filter(({ nome, sigla }) => normalizeText(`${nome} ${sigla}`).includes(termo));

  return { encontrados, campo: { temBusca, busca, onBuscar: setBusca, semResultado: encontrados.length === 0 } };
}

interface Props {
  readonly campo: ReturnType<typeof useBuscaDeDepartamento>['campo'];
  readonly className?: string;
  readonly avisoClassName?: string;
}

/** O campo, se há departamentos que o peçam, e o aviso de que nada foi achado. Fica logo antes da lista. */
export function BuscaDeDepartamento({
  campo: { temBusca, busca, onBuscar, semResultado },
  className,
  avisoClassName,
}: Props) {
  return (
    <>
      {temBusca && (
        <SearchInput value={busca} onChange={onBuscar} placeholder="Buscar departamento…" className={className} />
      )}
      {/* Montado antes de haver o que dizer, para o leitor de tela anunciar a mudança. */}
      <p role="status" className={cn('break-words text-center text-muted-foreground', semResultado && avisoClassName)}>
        {semResultado && `Nenhum departamento encontrado para “${busca.trim()}”.`}
      </p>
    </>
  );
}
