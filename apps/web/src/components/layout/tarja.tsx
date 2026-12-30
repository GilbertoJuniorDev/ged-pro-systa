'use client';

import { useState } from 'react';
import { ArrowLeftRight, Check } from 'lucide-react';
import { BuscaDeDepartamento, useBuscaDeDepartamento } from '@/components/departments/busca-de-departamento';
import { DepartmentIcon } from '@/components/departments/department-icon';
import { Dialog } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { usePopover } from '@/components/ui/use-popover';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useDepartmentDetails } from '@/hooks/use-departments';
import { useModoUso } from '@/hooks/use-modo-uso';
import type { SessionDepartment } from '@/lib/active-department';
import { cn } from '@/lib/utils';
import type { DepartmentSwitch } from './use-department-switch';

const FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface TarjaProps {
  readonly departmentSwitch: DepartmentSwitch;
}

/** Faixa no topo das telas internas: Departamento ativo, Modo de uso e troca de departamento. */
export function Tarja({ departmentSwitch }: TarjaProps) {
  const { department, departments } = useActiveDepartment();
  const detailsOf = useDepartmentDetails();
  const { modoUso } = useModoUso();
  const { awaitingDiscard, confirmDiscard, cancelDiscard } = departmentSwitch;

  return (
    <section
      aria-label="Departamento ativo"
      className="glass grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 border-b border-border px-4 py-2 sm:px-6 lg:px-8"
    >
      <div className="col-start-1 row-start-1 row-end-3">
        <DepartmentIcon department={detailsOf(department?.id)} />
      </div>
      <p className="col-start-2 row-start-1 text-xs text-muted-foreground">Departamento</p>
      {/* No celular o modo sobe para a linha do rótulo e deixa a de baixo para o nome. */}
      <span className="col-start-3 row-start-1 row-end-2 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold text-primary ring-1 ring-inset ring-primary/40 sm:row-end-3 sm:px-3 sm:py-1">
        Modo {modoUso}
      </span>
      <p
        title={department?.nome}
        className="col-start-2 col-end-4 row-start-2 line-clamp-2 break-words text-sm font-semibold leading-5 text-foreground sm:col-end-3 sm:text-base"
      >
        {department?.nome ?? 'Nenhum departamento disponível'}
      </p>
      {departments.length > 1 && <DepartmentPicker {...departmentSwitch} />}

      {awaitingDiscard && (
        <Dialog
          compact
          title="Descartar alterações?"
          description={`O que você preencheu nesta tela será perdido ao trocar para ${awaitingDiscard.nome}.`}
          cancelLabel="Continuar editando"
          submitLabel="Descartar e trocar"
          pendingLabel="Trocando…"
          tone="danger"
          onClose={cancelDiscard}
          onSubmit={confirmDiscard}
        />
      )}
    </section>
  );
}

function DepartmentPicker({ pendingId, request }: DepartmentSwitch) {
  const [isOpen, setIsOpen] = useState(false);
  const { containerRef, popoverRef, closeAndRefocus } = usePopover(isOpen, () => setIsOpen(false));
  const isPending = pendingId !== null;

  return (
    <div
      ref={containerRef}
      className="relative col-start-4 row-start-1 row-end-3"
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && !event.currentTarget.contains(next)) setIsOpen(false);
      }}
    >
      <button
        type="button"
        aria-label="Trocar departamento"
        aria-expanded={isOpen}
        aria-busy={isPending}
        disabled={isPending}
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(
          'flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-pill border border-border text-sm font-medium text-foreground transition-colors hover:bg-foreground/5 disabled:cursor-wait md:px-4',
          FOCUS,
        )}
      >
        {isPending ? (
          <Spinner className="size-4" />
        ) : (
          <ArrowLeftRight className="size-4 shrink-0" aria-hidden="true" />
        )}
        <span className="hidden md:inline">Trocar departamento</span>
      </button>

      {isOpen && (
        <div
          ref={popoverRef}
          popover="manual"
          className="absolute right-0 z-50 w-80 animate-fade-in rounded-card border border-border bg-surface-elevated p-1.5 text-foreground shadow-lg"
        >
          <DepartmentOptions
            onSelect={(department) => {
              closeAndRefocus();
              request(department);
            }}
          />
        </div>
      )}
    </div>
  );
}

/** Montada a cada abertura: a busca começa vazia. */
function DepartmentOptions({ onSelect }: { readonly onSelect: (department: SessionDepartment) => void }) {
  const { department: active, departments } = useActiveDepartment();
  const { encontrados, campo } = useBuscaDeDepartamento(departments);

  return (
    <>
      <BuscaDeDepartamento campo={campo} className="mb-1.5" avisoClassName="px-3 py-4 text-sm" />
      <ul aria-label="Departamentos" className="max-h-80 overflow-y-auto">
        {encontrados.map((department) => {
          const isActive = department.id === active?.id;
          return (
            <li key={department.id}>
              <button
                type="button"
                aria-current={isActive || undefined}
                onClick={() => onSelect(department)}
                className={cn(
                  'flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-control px-3 py-2 text-left text-sm transition-colors focus-visible:ring-inset',
                  FOCUS,
                  isActive ? 'bg-primary-soft font-semibold text-primary' : 'hover:bg-foreground/5',
                )}
              >
                <DepartmentIcon department={department} size="sm" />
                <span className="min-w-0 flex-1 break-words">{department.nome}</span>
                {isActive && <Check className="size-4 shrink-0" aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
