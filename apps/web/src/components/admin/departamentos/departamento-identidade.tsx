'use client';

import { useController, useWatch, type Control } from 'react-hook-form';
import { DepartmentIcon } from '@/components/departments/department-icon';
import { COLOR_LABELS, ICON_OPTIONS } from '@/components/departments/department-options';
import { DepartamentoCorPicker } from './departamento-cor-picker';
import { DepartamentoIconePicker } from './departamento-icone-picker';
import type { DepartamentoFormData } from './departamento-schema';

/** Ícone e cor de destaque, com a prévia de como o departamento aparece. */
export function DepartamentoIdentidade({ control }: { readonly control: Control<DepartamentoFormData> }) {
  const { field: icone } = useController({ control, name: 'icone' });
  const { field: cor } = useController({ control, name: 'cor' });
  const nome = useWatch({ control, name: 'nome' });

  return (
    <>
      <DepartamentoIconePicker value={icone.value} onChange={icone.onChange} />
      <DepartamentoCorPicker value={cor.value} onChange={cor.onChange} />
      <div role="group" aria-labelledby="departamento-previa">
        <p id="departamento-previa" className="mb-1 text-sm text-muted-foreground">
          Prévia
        </p>
        <div className="flex items-center gap-4 rounded-card border border-border bg-surface p-4">
          <DepartmentIcon department={{ icone: icone.value, cor: cor.value }} size="lg" />
          <div className="min-w-0">
            <p className="break-words font-heading font-semibold text-foreground">
              {nome.trim() || 'Nome do departamento'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {icone.value ? ICON_OPTIONS[icone.value].label : 'Ícone neutro'},{' '}
              {cor.value ? COLOR_LABELS[cor.value] : 'cor neutra'}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
