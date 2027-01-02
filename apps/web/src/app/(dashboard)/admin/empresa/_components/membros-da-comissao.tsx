'use client';

import { useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useFieldArray, useWatch, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { CampoDaComissao } from './campo-da-comissao';
import type { DadosDaComissao } from './comissao-form';

/** O mesmo que a API aceita. */
const MAX_MEMBROS = 50;

interface Props {
  readonly control: Control<DadosDaComissao>;
  readonly register: UseFormRegister<DadosDaComissao>;
  readonly erros: FieldErrors<DadosDaComissao>['comissao'];
}

/** Nome e cargo de cada membro; a ordem é a que sai na Listagem. */
export function MembrosDaComissao({ control, register, erros }: Props) {
  const { fields, append, remove } = useFieldArray({ control, name: 'comissao' });
  const membros = useWatch({ control, name: 'comissao' });
  const adicionar = useRef<HTMLButtonElement>(null);

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-foreground">Membros</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Quem estiver aqui na aprovação fica registrado na Listagem de Eliminação. Mudar a Comissão depois não altera
          as Listagens já aprovadas.
        </p>
      </div>

      {fields.length === 0 && <p className="text-sm text-muted-foreground">Nenhum membro cadastrado.</p>}

      {fields.map((field, i) => (
        <fieldset key={field.id} className="min-w-0 rounded-control border border-border p-4">
          <legend className="px-1 text-sm font-medium text-foreground">Membro {i + 1}</legend>
          <div className="grid gap-4 md:grid-cols-[1fr_1fr_auto]">
            <CampoDaComissao label="Nome" erro={erros?.[i]?.nome?.message} {...register(`comissao.${i}.nome`)} />
            <CampoDaComissao label="Cargo" erro={erros?.[i]?.cargo?.message} {...register(`comissao.${i}.cargo`)} />
            <button
              type="button"
              aria-label={`Remover ${membros[i]?.nome.trim() || `membro ${i + 1}`}`}
              onClick={() => {
                remove(i);
                adicionar.current?.focus();
              }}
              className="flex min-h-11 min-w-11 items-center justify-center self-start justify-self-end rounded-pill text-muted-foreground hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:mt-6.5"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        </fieldset>
      ))}

      <button
        ref={adicionar}
        type="button"
        disabled={fields.length >= MAX_MEMBROS}
        onClick={() => append({ nome: '', cargo: '' })}
        className="flex min-h-11 items-center gap-2 rounded-pill border border-border px-4 text-sm font-medium text-foreground hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
      >
        <Plus className="size-4" aria-hidden />
        Adicionar membro
      </button>
    </section>
  );
}
