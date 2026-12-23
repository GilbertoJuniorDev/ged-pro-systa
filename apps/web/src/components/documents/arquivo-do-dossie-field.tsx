'use client';

import { useState } from 'react';
import { ARQUIVO_STATUS } from '@/types';
import { useArquivo, useArquivos } from '@/hooks/use-arquivos';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { tituloDoArquivo } from '@/lib/arquivos';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';

interface Props {
  /** O departamento do Dossiê: a API só aceita Arquivo dele. */
  readonly departamentoId: string | undefined;
  /** Um Arquivo, `semArquivo.value`, ou vazio se nada foi escolhido. */
  readonly value: string;
  readonly onChange: (arquivoId: string) => void;
  /** A escolha dos Dossiês que não estão em Arquivo. */
  readonly semArquivo?: ComboboxOption;
  readonly placeholder?: string;
  readonly hint?: string;
}

/** O Arquivo aberto de um Dossiê, ou nenhum. Busca no servidor: a lista pode passar de 100. */
export function ArquivoDoDossieField({
  departamentoId,
  value,
  onChange,
  semArquivo = { value: '', label: 'Nenhum (dossiê avulso)' },
  placeholder,
  hint = 'O Dossiê pode ficar num Arquivo aberto do departamento ou avulso.',
}: Props) {
  const [busca, setBusca] = useState('');
  const { data: arquivos } = useArquivos({
    departamentoId,
    status: ARQUIVO_STATUS.ABERTO,
    search: useDebouncedValue(busca, 300) || undefined,
    limit: 100,
  });
  // A lista traz também os Arquivos só compartilhados com o departamento.
  const options = (arquivos?.data ?? [])
    .filter((a) => a.departamentoId === departamentoId)
    .map((a) => ({ value: a.id, label: tituloDoArquivo(a) }));

  // O escolhido pode estar encerrado, ou fora do que a busca trouxe.
  const foraDaLista = value !== '' && value !== semArquivo.value && !options.some((option) => option.value === value);
  const { data: escolhido, isError } = useArquivo(foraDaLista ? value : undefined);
  if (foraDaLista) {
    options.unshift({
      value,
      label: escolhido ? tituloDoArquivo(escolhido) : isError ? 'Arquivo atual' : 'Carregando…',
    });
  }

  return (
    <div>
      <label className="mb-1 block text-sm text-muted-foreground" htmlFor="arquivoId">
        Arquivo
      </label>
      <Combobox
        id="arquivoId"
        value={value}
        onValueChange={onChange}
        options={[semArquivo, ...options]}
        placeholder={placeholder}
        onSearch={setBusca}
      />
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
