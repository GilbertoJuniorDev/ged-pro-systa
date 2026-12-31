'use client';

import { useId } from 'react';
import type { DepartamentoDoUsuarioDto } from '@ged/types';
import { BuscaDeDepartamento, useBuscaDeDepartamento } from '@/components/departments/busca-de-departamento';
import { DepartmentIcon } from '@/components/departments/department-icon';
import { Spinner } from '@/components/ui/spinner';
import type { SessionDepartment } from '@/lib/active-department';
import { cn } from '@/lib/utils';
import { PendenciasNoCartao, PerfilNoCartao, type PendenciasDoCartao } from './resumo-do-cartao';

export type SelectableDepartment = Pick<DepartamentoDoUsuarioDto, 'id' | 'nome' | 'sigla' | 'icone' | 'cor'> & {
  /** O nome do perfil da pessoa nele. Nulo: ela o acessa por acessar todos os departamentos. */
  readonly perfil: string | null;
};

interface DepartmentCardsProps {
  readonly departamentos: readonly SelectableDepartment[];
  readonly pendingId: string | null;
  readonly pendenciasDe: (departamentoId: string) => PendenciasDoCartao;
  readonly onSelect: (departamento: SessionDepartment) => void;
}

export function DepartmentCards({ departamentos, pendingId, pendenciasDe, onSelect }: DepartmentCardsProps) {
  const { encontrados, campo } = useBuscaDeDepartamento(departamentos);

  return (
    <>
      <BuscaDeDepartamento campo={campo} className="mx-auto mb-6 max-w-md" />
      <ul aria-label="Departamentos" className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
        {encontrados.map((departamento) => (
          <li key={departamento.id}>
            <DepartmentCard
              departamento={departamento}
              pendencias={pendenciasDe(departamento.id)}
              isPending={pendingId === departamento.id}
              isDisabled={pendingId !== null}
              onSelect={() => onSelect(departamento)}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

interface DepartmentCardProps {
  readonly departamento: SelectableDepartment;
  readonly pendencias: PendenciasDoCartao;
  readonly isPending: boolean;
  readonly isDisabled: boolean;
  readonly onSelect: () => void;
}

function DepartmentCard({ departamento, pendencias, isPending, isDisabled, onSelect }: DepartmentCardProps) {
  const id = useId();

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={isDisabled}
      aria-busy={isPending}
      aria-labelledby={`${id}-nome`}
      aria-describedby={`${id}-sigla ${id}-perfil ${id}-pendencias`}
      className={cn(
        'flex size-full cursor-pointer items-center gap-4 rounded-card border border-border bg-surface p-4 text-left transition duration-(--motion-base) sm:flex-col sm:justify-center sm:px-6 sm:py-8 sm:text-center',
        'hover:-translate-y-0.5 hover:border-primary hover:shadow-lg',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        'disabled:pointer-events-none',
        isPending ? 'border-primary' : isDisabled && 'opacity-50',
      )}
    >
      {isPending ? (
        <span className="flex size-14 shrink-0 items-center justify-center text-primary">
          <Spinner />
        </span>
      ) : (
        <DepartmentIcon department={departamento} size="lg" />
      )}
      <span className="min-w-0 max-w-full">
        <span id={`${id}-nome`} className="block break-words font-heading font-semibold text-foreground">
          {departamento.nome}
        </span>
        <span id={`${id}-sigla`} className="mt-1 block font-mono text-xs text-muted-foreground">
          {departamento.sigla}
        </span>
        <PerfilNoCartao id={`${id}-perfil`} perfil={departamento.perfil} />
        <PendenciasNoCartao id={`${id}-pendencias`} pendencias={pendencias} />
      </span>
    </button>
  );
}
