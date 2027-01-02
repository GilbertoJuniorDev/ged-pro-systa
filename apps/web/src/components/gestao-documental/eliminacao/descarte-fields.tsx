'use client';

import { useId } from 'react';
import type { ItemDaListagemDto } from '@ged/types';
import { Combobox } from '@/components/ui/combobox';
import { FormSection } from '@/components/ui/form-section';
import { chaveDoItem } from '../itens';

/** Por item, o que se faz com o papel. */
export type Descartes = Readonly<Record<string, string>>;

const METODOS = ['Fragmentação', 'Reciclagem'].map((metodo) => ({ value: metodo, label: metodo }));

interface Props {
  /** Só os que têm papel. */
  readonly itens: readonly ItemDaListagemDto[];
  readonly value: Descartes;
  readonly onChange: (descartes: Descartes) => void;
}

/** O método de descarte de cada item em papel, com um atalho para dar o mesmo a todos. */
export function DescarteFields({ itens, value, onChange }: Props) {
  const [metodo = '', ...outros] = new Set(itens.map((item) => value[chaveDoItem(item)] ?? ''));
  const deTodos = outros.length === 0 ? metodo : '';

  return (
    <FormSection title="Descarte do papel">
      {itens.length > 1 && (
        <Metodo
          label="Descarte de todos os itens em papel"
          value={deTodos}
          onChange={(novo) => onChange(Object.fromEntries(itens.map((item) => [chaveDoItem(item), novo])))}
        />
      )}
      {itens.map((item) => (
        <Metodo
          key={chaveDoItem(item)}
          label={`Descarte de ${item.nome}`}
          value={value[chaveDoItem(item)] ?? ''}
          onChange={(novo) => onChange({ ...value, [chaveDoItem(item)]: novo })}
        />
      ))}
    </FormSection>
  );
}

interface MetodoProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (metodo: string) => void;
}

function Metodo({ label, value, onChange }: MetodoProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium wrap-anywhere text-foreground">
        {label}
      </label>
      <Combobox id={id} value={value} onValueChange={onChange} options={METODOS} placeholder="Escolha o método" />
    </div>
  );
}
