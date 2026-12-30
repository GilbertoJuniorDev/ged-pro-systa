'use client';

import { NIVEL_ACESSO, type NivelAcesso } from '@/types';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { ReadOnlyField } from '@/components/ui/read-only-field';
import { NIVEL_ACESSO_LABEL } from './nivel-acesso-badge';

const OPTIONS: readonly ComboboxOption[] = Object.values(NIVEL_ACESSO).map((value) => ({
  value,
  label: NIVEL_ACESSO_LABEL[value],
}));

function isNivelAcesso(value: string): value is NivelAcesso {
  return Object.values<string>(NIVEL_ACESSO).includes(value);
}

interface Props {
  readonly id: string;
  readonly value: NivelAcesso | undefined;
  readonly onChange: (value: NivelAcesso) => void;
  readonly placeholder?: string;
  /** Se a pessoa gerencia o Nível de acesso no departamento do item; senão, só o lê. */
  readonly podeMudar: boolean;
}

const QUEM_VE_O_NOME = 'O nome aparece para todo o departamento e na Auditoria, mesmo que o item seja Sigiloso.';

/** Nível de acesso de um contêiner (Arquivo ou Dossiê): quem vê o nome dele e a regra de cascata. */
export function NivelAcessoField({ id, value, onChange, placeholder = 'Selecionar…', podeMudar }: Props) {
  if (!podeMudar) {
    return (
      <ReadOnlyField
        label="Nível de acesso"
        value={value ? NIVEL_ACESSO_LABEL[value] : placeholder}
        hint={`Só quem gerencia o nível de acesso no departamento pode mudá-lo. ${QUEM_VE_O_NOME}`}
      />
    );
  }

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
        Itens contidos menos restritos sobem junto; rebaixar não altera os itens contidos. {QUEM_VE_O_NOME}
      </p>
    </div>
  );
}
