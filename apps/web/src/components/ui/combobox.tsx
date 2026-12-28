'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePopover } from './use-popover';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ComboboxOption {
  readonly label: string;
  readonly value: string;
  /** Aparece desabilitada, com este motivo embaixo do nome. */
  readonly disabledReason?: string;
}

interface ComboboxProps {
  readonly id?: string;
  readonly value?: string;
  readonly onValueChange: (value: string) => void;
  readonly options: readonly ComboboxOption[];
  readonly placeholder?: string;
  readonly searchPlaceholder?: string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly error?: boolean;
  /** Para buscar as opções no servidor: recebe o que se digita, e vazio ao abrir. */
  readonly onSearch?: (query: string) => void;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function Combobox({
  id,
  value,
  onValueChange,
  options,
  placeholder = 'Selecionar…',
  searchPlaceholder = 'Buscar…',
  disabled = false,
  className,
  error = false,
  onSearch,
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const { containerRef, popoverRef, closeAndRefocus } = usePopover(open, () => setOpen(false));
  const partId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedOption = options.find((o) => o.value === value);

  const filtered = query.trim()
    ? options.filter((o) =>
        o.label.toLowerCase().includes(query.toLowerCase()),
      )
    : options;

  function search(text: string): void {
    setQuery(text);
    onSearch?.(text);
  }

  // Focus search on open
  useEffect(() => {
    if (open) {
      search('');
      setActiveIndex(0);
      requestAnimationFrame(() => searchRef.current?.focus());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir
  }, [open]);

  // Scroll active item into view
  useEffect(() => {
    const item = listRef.current?.children[activeIndex] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  function select(option: ComboboxOption) {
    if (option.disabledReason) return;
    onValueChange(option.value);
    closeAndRefocus();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (filtered[activeIndex]) select(filtered[activeIndex]);
        break;
    }
  }

  // Reset active index when filter changes
  useEffect(() => { setActiveIndex(0); }, [query]);

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      {/* Trigger */}
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-describedby={`${partId}-value`} // com um <label>, o texto do botão não é lido
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'min-h-11 w-full flex items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-sm transition-colors',
          'border bg-background text-left',
          error
            ? 'border-danger focus:ring-danger'
            : 'border-border focus:ring-ring',
          'focus:outline-none focus:ring-2 focus:border-transparent',
          selectedOption ? 'text-foreground' : 'text-muted-foreground',
          disabled && 'opacity-50 cursor-not-allowed',
        )}
      >
        <span id={`${partId}-value`} className="flex-1 truncate">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={cn(
            'w-4 h-4 shrink-0 text-muted-foreground transition-transform duration-200',
            open && 'rotate-180',
          )}
        />
      </button>

      {/* Popover */}
      {open && (
        <div
          ref={popoverRef}
          popover="manual"
          className={cn(
            'absolute z-50 mt-2 w-max min-w-[var(--anchor-width,100%)] overflow-hidden rounded-xl border border-border',
            'animate-dropdown-in bg-surface-elevated shadow-lg',
          )}
        >
          {/* Search input */}
          <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
            <Search className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => search(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              aria-controls={`${partId}-list`}
              aria-activedescendant={filtered[activeIndex] && `${partId}-option-${activeIndex}`}
              className={cn(
                'flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground',
                'focus:outline-none',
              )}
            />
          </div>

          {/* Options list */}
          <ul
            ref={listRef}
            id={`${partId}-list`}
            className="max-h-52 overflow-y-auto py-1"
            role="listbox"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                Nenhuma opção encontrada
              </li>
            ) : (
              filtered.map((option, i) => {
                const isSelected = option.value === value;
                const isActive = i === activeIndex;

                return (
                  <li
                    key={option.value}
                    id={`${partId}-option-${i}`}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={option.disabledReason ? true : undefined}
                    onMouseEnter={() => setActiveIndex(i)}
                    onClick={() => select(option)}
                    className={cn(
                      'flex items-center gap-2.5 px-3 py-2 text-sm transition-colors select-none',
                      isActive ? 'bg-foreground/10' : 'hover:bg-foreground/5',
                      isSelected ? 'text-primary' : 'text-foreground',
                      option.disabledReason ? 'cursor-not-allowed text-muted-foreground' : 'cursor-pointer',
                    )}
                  >
                    <Check
                      className={cn(
                        'w-3.5 h-3.5 shrink-0',
                        isSelected ? 'opacity-100 text-primary' : 'opacity-0',
                      )}
                    />
                    {option.disabledReason ? (
                      <span className="min-w-0 max-w-72 wrap-anywhere">
                        {option.label}
                        <span className="block text-xs">{option.disabledReason}</span>
                      </span>
                    ) : (
                      <span className="truncate">{option.label}</span>
                    )}
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
