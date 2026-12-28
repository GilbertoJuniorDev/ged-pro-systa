'use client';

import { useMemo } from 'react';
import type { Role } from '@ged/types';
import { useDepartments } from '@/hooks/use-departments';
import { isFullAccessRole } from '@/hooks/use-permissions';
import { Checkbox } from '@/components/ui/checkbox';
import { InfoNote } from '@/components/ui/info-note';
import { cn } from '@/lib/utils';

interface Props {
  /** Papel escolhido para o usuário: administradores não têm departamentos próprios. */
  readonly role: Role;
  readonly value: readonly string[];
  readonly onChange: (departamentoIds: string[]) => void;
  /** Colunas e altura da lista. */
  readonly className?: string;
}

/** Escolha dos departamentos de um usuário, entre os ativos. */
export function DepartamentosChecklist({ role, value, onChange, className }: Props) {
  const { data } = useDepartments();
  const departamentos = useMemo(
    () => (data ?? []).filter((d) => d.isActive).sort((a, b) => a.nome.localeCompare(b.nome)),
    [data],
  );

  if (isFullAccessRole(role)) {
    return (
      <InfoNote>
        <p>Administradores acessam todos os departamentos.</p>
      </InfoNote>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-foreground/5 overflow-hidden">
      {departamentos.length === 0 ? (
        <p className="text-xs text-muted-foreground italic text-center py-4">Nenhum departamento cadastrado.</p>
      ) : (
        <div className={cn('px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-2', className)}>
          {departamentos.map(({ id, nome }) => (
            <label key={id} className="flex items-start gap-3 cursor-pointer group">
              <Checkbox
                className="mt-0.5"
                checked={value.includes(id)}
                onChange={(e) => onChange(e.target.checked ? [...value, id] : value.filter((item) => item !== id))}
              />
              <span className="min-w-0 break-words text-sm text-foreground leading-tight">{nome}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
