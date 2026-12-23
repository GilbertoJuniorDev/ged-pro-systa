'use client';

import { useState } from 'react';
import { ARQUIVO_STATUS } from '@/types';
import { useArquivo, useArquivos } from '@/hooks/use-arquivos';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { tituloDoArquivo } from '@/lib/arquivos';
import { Combobox } from '@/components/ui/combobox';

interface Props {
  /** O departamento do Dossiê: a API só aceita Arquivo dele. */
  readonly departamentoId: string | undefined;
  /** Vazio = Dossiê avulso. */
  readonly value: string;
  readonly onChange: (arquivoId: string) => void;
}

/** O Arquivo aberto onde o Dossiê fica, ou nenhum. Busca no servidor: a lista pode passar de 100. */
export function ArquivoDoDossieField({ departamentoId, value, onChange }: Props) {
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
  const foraDaLista = value !== '' && !options.some((option) => option.value === value);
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
        options={[{ value: '', label: 'Nenhum (dossiê avulso)' }, ...options]}
        onSearch={setBusca}
      />
      <p className="mt-1 text-xs text-muted-foreground">
        O Dossiê pode ficar num Arquivo aberto do departamento ou avulso.
      </p>
    </div>
  );
}
