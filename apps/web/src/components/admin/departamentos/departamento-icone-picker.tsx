'use client';

import { useState } from 'react';
import type { DepartmentIcon } from '@ged/types';
import { Building2, type LucideIcon } from 'lucide-react';
import { searchDepartmentIcons } from '@/components/departments/department-options';
import { SearchInput } from '@/components/ui/search-input';

interface DepartamentoIconePickerProps {
  readonly value: DepartmentIcon | null;
  readonly onChange: (value: DepartmentIcon | null) => void;
}

export function DepartamentoIconePicker({ value, onChange }: DepartamentoIconePickerProps) {
  const [busca, setBusca] = useState('');
  const temBusca = busca.trim() !== '';
  const icones = searchDepartmentIcons(busca);

  return (
    <fieldset>
      <legend className="mb-1 text-sm text-muted-foreground">Ícone</legend>
      {/* Enter na busca não envia o cadastro pela metade. */}
      <div onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}>
        <SearchInput value={busca} onChange={setBusca} placeholder="Buscar ícone…" className="mb-2" />
      </div>
      <div className="flex max-h-48 flex-wrap content-start gap-1 overflow-y-auto rounded-control border border-border bg-background p-1.5">
        {!temBusca && (
          <IconRadio Icon={Building2} label="Neutro" isSelected={value === null} onSelect={() => onChange(null)} />
        )}
        {icones.map(({ value: icone, Icon, label }) => (
          <IconRadio
            key={icone}
            Icon={Icon}
            label={label}
            isSelected={value === icone}
            onSelect={() => onChange(icone)}
          />
        ))}
        <p role="status" className="w-full text-center text-sm text-muted-foreground">
          {icones.length === 0 && <span className="block py-3">Nenhum ícone encontrado.</span>}
        </p>
      </div>
    </fieldset>
  );
}

interface IconRadioProps {
  readonly Icon: LucideIcon;
  readonly label: string;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
}

function IconRadio({ Icon, label, isSelected, onSelect }: IconRadioProps) {
  return (
    <span className="relative size-11">
      <input
        type="radio"
        name="departamento-icone"
        aria-label={label}
        title={label}
        checked={isSelected}
        onChange={onSelect}
        className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
      />
      <span
        aria-hidden="true"
        className="flex size-full items-center justify-center rounded-control text-foreground transition-colors peer-checked:bg-primary peer-checked:text-primary-foreground peer-hover:not-peer-checked:bg-foreground/10 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background"
      >
        <Icon className="size-5" />
      </span>
    </span>
  );
}
