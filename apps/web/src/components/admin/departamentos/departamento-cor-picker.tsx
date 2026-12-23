'use client';

import { Check } from 'lucide-react';
import { DEPARTMENT_COLORS, type DepartmentColor } from '@ged/types';
import { COLOR_CLASSES, COLOR_LABELS } from '@/components/departments/department-options';
import { cn } from '@/lib/utils';

const OPTIONS = [
  { value: null, label: 'Neutra', className: 'bg-foreground/10 text-foreground' },
  ...DEPARTMENT_COLORS.map((cor) => ({
    value: cor,
    label: COLOR_LABELS[cor],
    className: cn(COLOR_CLASSES[cor], 'text-department-foreground'),
  })),
] as const;

interface DepartamentoCorPickerProps {
  readonly value: DepartmentColor | null;
  readonly onChange: (value: DepartmentColor | null) => void;
}

/** Cada cor traz o nome escrito, e a escolhida, um sinal: a cor nunca informa sozinha. */
export function DepartamentoCorPicker({ value, onChange }: DepartamentoCorPickerProps) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm text-muted-foreground">Cor de destaque</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {OPTIONS.map(({ value: cor, label, className }) => (
          <label key={label} className="relative block cursor-pointer">
            <input
              type="radio"
              name="departamento-cor"
              checked={value === cor}
              onChange={() => onChange(cor)}
              className="peer absolute inset-0 size-full cursor-pointer opacity-0"
            />
            <span className="flex min-h-11 items-center gap-2 rounded-control border border-border px-2 text-sm text-foreground transition-colors peer-checked:border-primary peer-checked:ring-1 peer-checked:ring-primary peer-hover:bg-foreground/5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
              <span
                aria-hidden="true"
                className={cn('flex size-6 shrink-0 items-center justify-center rounded-full', className)}
              >
                {value === cor && <Check className="size-4" />}
              </span>
              {label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
