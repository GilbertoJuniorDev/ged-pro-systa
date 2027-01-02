'use client';

import { useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { cn, formatBytes } from '@/lib/utils';
import { ERROR_CLASS, INPUT_CLASS, LABEL_CLASS } from '@/components/ui/form-styles';
import { AjustesDoDocumento } from './ajustes-do-documento';
import type { Ajustes, DocumentoEscolhido } from './documentos-escolhidos';

export type CamposDeTodos = Readonly<Record<keyof Ajustes, string>>;

const NOME_DO_CAMPO: Readonly<Record<keyof Ajustes, string>> = {
  tipoDocumentalId: 'Tipo documental',
  dataDocumento: 'Data do documento',
  validade: 'Validade',
};
const emLista = new Intl.ListFormat('pt-BR', { type: 'conjunction' });

function resumoDos(ajustes: Ajustes): string {
  const campos = (Object.keys(NOME_DO_CAMPO) as (keyof Ajustes)[]).filter((campo) => ajustes[campo] !== undefined);
  return campos.length === 0
    ? 'Usa os campos de todos'
    : `Só deste: ${emLista.format(campos.map((campo) => NOME_DO_CAMPO[campo]))}`;
}

interface Props {
  /** Começo dos ids dos campos. */
  readonly campo: string;
  readonly documento: DocumentoEscolhido;
  readonly deTodos: CamposDeTodos;
  readonly erro: string | undefined;
  readonly onAjustar: (documento: DocumentoEscolhido) => void;
  readonly onRemover: () => void;
}

/** Um entre vários documentos a protocolar. */
export function DocumentoDaLista({ campo, documento, deTodos, erro, onAjustar, onRemover }: Props) {
  const [aberto, setAberto] = useState(false);
  const { file, nome, ajustes } = documento;

  return (
    <div role="group" aria-label={file.name} className="rounded-xl border border-border bg-background p-3 sm:p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
          <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
        </div>
        <button
          type="button"
          onClick={onRemover}
          aria-label={`Remover ${file.name}`}
          className="-mt-1.5 -mr-1.5 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <label htmlFor={`${campo}-nome`} className={cn(LABEL_CLASS, 'mt-2')}>
        Nome <span className="text-danger">*</span>
      </label>
      <input
        id={`${campo}-nome`}
        value={nome}
        onChange={(e) => onAjustar({ ...documento, nome: e.target.value })}
        aria-invalid={!!erro}
        aria-describedby={erro && `${campo}-nome-erro`}
        className={cn(INPUT_CLASS, erro && 'border-danger focus:ring-danger')}
      />
      {erro && (
        <p id={`${campo}-nome-erro`} className={ERROR_CLASS}>
          {erro}
        </p>
      )}

      <div className="mt-1 flex flex-wrap items-center gap-x-3">
        <button
          type="button"
          aria-expanded={aberto}
          aria-controls={`${campo}-ajustes`}
          onClick={() => setAberto(!aberto)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-sm text-sm font-medium text-primary transition-colors hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            className={cn('size-4 transition-transform duration-(--motion-fast)', aberto && 'rotate-180')}
            aria-hidden="true"
          />
          Ajustar só este
        </button>
        <p className="text-xs text-muted-foreground">{resumoDos(ajustes)}</p>
      </div>
      <div id={`${campo}-ajustes`} hidden={!aberto}>
        {aberto && (
          <AjustesDoDocumento
            campo={campo}
            ajustes={ajustes}
            deTodos={deTodos}
            onChange={(novos) => onAjustar({ ...documento, ajustes: novos })}
          />
        )}
      </div>
    </div>
  );
}
