'use client';

import { NIVEL_ACESSO, type NivelAcesso } from '@/types';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';

const OPTIONS: readonly ComboboxOption[] = [
  { value: NIVEL_ACESSO.PUBLICO, label: 'Público' },
  { value: NIVEL_ACESSO.RESTRITO, label: 'Restrito' },
  { value: NIVEL_ACESSO.SIGILOSO, label: 'Sigiloso' },
];

function isNivelAcesso(value: string): value is NivelAcesso {
  return Object.values<string>(NIVEL_ACESSO).includes(value);
}

interface Props {
  readonly id: string;
  readonly value: NivelAcesso | undefined;
  readonly onChange: (value: NivelAcesso) => void;
  readonly placeholder?: string;
}

/** Nível de acesso de um contêiner (Arquivo ou Dossiê), com o aviso da regra de cascata. */
export function NivelAcessoField({ id, value, onChange, placeholder = 'Selecionar…' }: Props) {
  return (
    <div>
      <label className="block text-sm text-muted-foreground mb-1" htmlFor={id}>
        Nível de acesso
      </label>
      <Combobox
        id={id}
        value={value ?? ''}
        onValueChange={(next) => {
          if (isNivelAcesso(next)) onChange(next);
        }}
        options={OPTIONS}
        placeholder={placeholder}
      />
      <p className="text-xs text-muted-foreground mt-1">
        Itens contidos menos restritos sobem junto; rebaixar não altera os itens contidos.
      </p>
    </div>
  );
}
