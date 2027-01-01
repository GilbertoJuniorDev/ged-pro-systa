'use client';

import { useId, useState } from 'react';
import { useEnderecamentos } from '@/hooks/use-enderecamento';
import { opcoesDeLocal } from '@/lib/enderecamento';
import { Combobox } from '@/components/ui/combobox';

interface Props {
  /** Recebe o caminho do local, que é o que a guia registra; vazio quando não muda. */
  readonly onChange: (caminho: string) => void;
}

/** Para onde vão os itens físicos, entre os locais do Endereçamento. */
export function NovoLocalField({ onChange }: Props) {
  const id = useId();
  const { data: locais } = useEnderecamentos();
  const [localId, setLocalId] = useState('');
  const opcoes = opcoesDeLocal(locais ?? []);

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-foreground">
        Novo local (opcional)
      </label>
      <Combobox
        id={id}
        value={localId}
        onValueChange={(value) => {
          setLocalId(value);
          onChange(opcoes.find((opcao) => opcao.value === value)?.label ?? '');
        }}
        options={[{ value: '', label: 'Não muda de local' }, ...opcoes]}
        placeholder="Não muda de local"
      />
      <p className="mt-1 text-xs text-muted-foreground">Para itens em papel. O local escolhido sai no PDF.</p>
    </div>
  );
}
