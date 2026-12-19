import { useId, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Combobox, type ComboboxOption } from './combobox';

interface FilterBarProps {
  readonly children: ReactNode;
  /** Há filtro ligado, inclusive os dos indicadores. */
  readonly isActive: boolean;
  readonly onClear: () => void;
}

/** Filtros de uma lista, com "Limpar filtros" quando há algum ligado. */
export function FilterBar({ children, isActive, onClear }: FilterBarProps) {
  return (
    <div role="group" aria-label="Filtros" className="mb-4 flex flex-wrap items-end gap-3 sm:gap-4">
      {children}
      {isActive && (
        <button
          type="button"
          onClick={onClear}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-pill px-3 text-sm font-medium text-primary transition-colors hover:bg-foreground/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" aria-hidden="true" />
          Limpar filtros
        </button>
      )}
    </div>
  );
}

interface FilterSelectProps {
  readonly label: string;
  /** Vazio = sem filtro. */
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly options: readonly ComboboxOption[];
  /** Nome da opção vazia: "Todas as fases". */
  readonly allLabel: string;
  /** Opções buscadas no servidor conforme se digita. */
  readonly onSearch?: (query: string) => void;
}

export function FilterSelect({ label, value, onChange, options, allLabel, onSearch }: FilterSelectProps) {
  const id = useId();
  return (
    <div className="w-full sm:w-56">
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <Combobox
        id={id}
        value={value}
        onValueChange={onChange}
        options={[{ value: '', label: allLabel }, ...options]}
        placeholder={allLabel}
        onSearch={onSearch}
      />
    </div>
  );
}
