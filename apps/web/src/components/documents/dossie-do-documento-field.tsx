'use client';

import { useOpcoesDeDossie } from '@/hooks/use-opcoes-do-acervo';
import { Combobox } from '@/components/ui/combobox';

interface Props {
  readonly value: string;
  readonly onChange: (dossieId: string) => void;
  /** O departamento do documento, de onde saem os Dossiês. */
  readonly departamentoId: string | undefined;
  readonly podeEditar: boolean;
  /** O nome da Classe na tela, quando a troca só é aceita se ela continuar a mesma. */
  readonly classeQueFica: string | undefined;
}

/** O Dossiê de um Documento já registrado, ou nenhum. */
export function DossieDoDocumentoField({ value, onChange, departamentoId, podeEditar, classeQueFica }: Props) {
  const dossies = useOpcoesDeDossie({ query: { departamentoId }, value });
  const nota = !podeEditar
    ? 'Só muda para quem pode editar este documento.'
    : dossies.semAcesso
      ? 'Só quem vê este dossiê pode tirar o documento dele.'
      : classeQueFica &&
        `Como você não classifica este documento, a troca só é aceita se a ${classeQueFica} dele continuar a mesma.`;

  return (
    <div>
      <label htmlFor="classificacao-dossieId" className="mb-1 block text-sm text-muted-foreground">
        Dossiê
      </label>
      <Combobox
        id="classificacao-dossieId"
        value={value}
        onValueChange={onChange}
        options={[{ value: '', label: 'Nenhum (avulso)' }, ...dossies.options]}
        onSearch={dossies.onSearch}
        placeholder="Nenhum (avulso)"
        disabled={!podeEditar || dossies.semAcesso}
      />
      {nota && <p className="mt-1 text-xs text-muted-foreground">{nota}</p>}
    </div>
  );
}
