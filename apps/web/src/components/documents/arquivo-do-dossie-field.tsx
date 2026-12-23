'use client';

import { ARQUIVO_STATUS } from '@/types';
import { useOpcoesDeArquivo } from '@/hooks/use-opcoes-do-acervo';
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

/** O Arquivo aberto de um Dossiê, ou nenhum. */
export function ArquivoDoDossieField({
  departamentoId,
  value,
  onChange,
  semArquivo = { value: '', label: 'Nenhum (dossiê avulso)' },
  placeholder,
  hint = 'O Dossiê pode ficar num Arquivo aberto do departamento ou avulso.',
}: Props) {
  const { options, onSearch } = useOpcoesDeArquivo({
    query: { departamentoId, status: ARQUIVO_STATUS.ABERTO },
    value: value === semArquivo.value ? '' : value,
    // A lista traz também os Arquivos só compartilhados com o departamento.
    aceita: (arquivo) => arquivo.departamentoId === departamentoId,
    semNome: 'Arquivo atual',
  });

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
        onSearch={onSearch}
      />
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
