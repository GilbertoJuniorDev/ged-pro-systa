'use client';

import { useClasses } from '@/hooks/use-classes';
import { classesSelecionaveis, rotuloClasse } from '@/lib/classes';
import { Combobox } from '@/components/ui/combobox';

interface Props {
  readonly id: string;
  /** "Categoria" no RED, nas telas em que a Classe aparece assim. */
  readonly label?: string;
  readonly departamentoId: string | undefined;
  readonly value: string | undefined;
  readonly onChange: (classeId: string) => void;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly error?: string;
  readonly hint?: string;
  /** Oferece ficar sem Classe, com este nome. */
  readonly emptyLabel?: string;
}

/** Seleção de Classe folha do Plano de Classificação, filtrada pela restrição de departamento. */
export function ClasseField({
  id,
  label = 'Classe',
  departamentoId,
  value,
  onChange,
  placeholder = 'Selecione a Classe',
  disabled,
  error,
  hint,
  emptyLabel,
}: Props) {
  const { data: classes = [] } = useClasses();
  const selecionaveis = classesSelecionaveis(classes, departamentoId);
  // A já gravada continua visível, mesmo que não se possa mais escolhê-la.
  const atual = classes.find((c) => c.id === value && !selecionaveis.includes(c));
  const options = [
    ...(emptyLabel === undefined ? [] : [{ value: '', label: emptyLabel }]),
    ...[...(atual ? [atual] : []), ...selecionaveis].map((c) => ({ value: c.id, label: rotuloClasse(c) })),
  ];

  return (
    <div>
      <label className="block text-sm text-muted-foreground mb-1" htmlFor={id}>
        {label}
      </label>
      <Combobox
        id={id}
        value={value ?? ''}
        onValueChange={onChange}
        options={options}
        placeholder={placeholder}
        disabled={disabled}
        error={!!error}
      />
      {error ? (
        <p className="text-danger text-xs mt-1">{error}</p>
      ) : (
        hint && <p className="text-xs text-muted-foreground mt-1">{hint}</p>
      )}
    </div>
  );
}
