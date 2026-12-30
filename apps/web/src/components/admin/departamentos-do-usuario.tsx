'use client';

import { useState } from 'react';
import type { DepartmentListItemDto, UserDto } from '@/types';
import { quantos } from '@/lib/quantos';

const VISIVEIS = 3;

interface Props {
  readonly user: UserDto;
  /** Pelo perfil da empresa, ou por ser o Super Admin. */
  readonly acessaTodos: boolean;
  /** `undefined` enquanto carrega, ou se a consulta falhou. */
  readonly departamentos: readonly DepartmentListItemDto[] | undefined;
}

/** Os departamentos de um usuário na lista, com o perfil em cada um: os primeiros e, a pedido, os demais. */
export function DepartamentosDoUsuario({ user, acessaTodos, departamentos }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const total = user.departamentos.length;

  if (acessaTodos) return 'Todos';
  if (total === 0) return 'Nenhum';
  if (!departamentos) return quantos(total, 'departamento', 'departamentos');

  const nomes = departamentos
    .flatMap(({ id, nome, isActive }) => {
      const perfil = user.departamentos.find(({ departamentoId }) => departamentoId === id)?.perfil;
      return perfil ? [{ id, texto: `${isActive ? nome : `${nome} (inativo)`}: ${perfil.nome}` }] : [];
    })
    .sort((a, b) => a.texto.localeCompare(b.texto, 'pt-BR'));
  const ocultos = nomes.length - VISIVEIS;

  return (
    <>
      <ul className="space-y-0.5 text-foreground">
        {(isOpen ? nomes : nomes.slice(0, VISIVEIS)).map(({ id, texto }) => (
          <li key={id} className="wrap-anywhere">
            {texto}
          </li>
        ))}
      </ul>
      {ocultos > 0 && (
        <button
          type="button"
          aria-expanded={isOpen}
          aria-label={
            isOpen
              ? `Mostrar menos departamentos de ${user.name}`
              : `Mais ${quantos(ocultos, 'departamento', 'departamentos')} de ${user.name}`
          }
          onClick={() => setIsOpen((prev) => !prev)}
          className="-ml-3 inline-flex min-h-11 cursor-pointer items-center rounded-pill px-3 text-xs font-medium text-primary transition-colors hover:bg-foreground/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isOpen ? 'Mostrar menos' : `Mais ${ocultos}`}
        </button>
      )}
    </>
  );
}
