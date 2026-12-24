'use client';

import type { ReactNode } from 'react';
import type { Control, FieldErrors, UseFormRegister } from 'react-hook-form';
import { cn } from '@/lib/utils';
import { DepartamentoIdentidade } from './departamento-identidade';
import type { DepartamentoFormData } from './departamento-schema';

const CONTROL =
  'w-full rounded-control border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring';

interface DepartamentoFieldsProps {
  readonly register: UseFormRegister<DepartamentoFormData>;
  readonly control: Control<DepartamentoFormData>;
  readonly errors: FieldErrors<DepartamentoFormData>;
  readonly siglaHelp: string;
}

/** Campos do cadastro de departamento, os mesmos ao criar e ao editar. */
export function DepartamentoFields({ register, control, errors, siglaHelp }: DepartamentoFieldsProps) {
  return (
    <>
      <Field id="departamento-nome" label="Nome" required error={errors.nome?.message}>
        <input
          id="departamento-nome"
          {...register('nome')}
          placeholder="ex: Recursos Humanos"
          className={CONTROL}
        />
      </Field>
      <Field id="departamento-sigla" label="Sigla" required error={errors.sigla?.message} help={siglaHelp}>
        <input
          id="departamento-sigla"
          {...register('sigla')}
          placeholder="ex: RH"
          maxLength={10}
          aria-describedby="departamento-sigla-ajuda"
          className={cn(CONTROL, 'uppercase placeholder:normal-case')}
        />
      </Field>
      <Field id="departamento-descricao" label="Descrição" error={errors.descricao?.message}>
        <textarea
          id="departamento-descricao"
          {...register('descricao')}
          rows={2}
          placeholder="Descreva o que este departamento representa..."
          className={cn(CONTROL, 'resize-none')}
        />
      </Field>
      <DepartamentoIdentidade control={control} />
    </>
  );
}

interface FieldProps {
  readonly id: string;
  readonly label: string;
  readonly required?: boolean;
  readonly help?: string;
  readonly error?: string;
  readonly children: ReactNode;
}

function Field({ id, label, required = false, help, error, children }: FieldProps) {
  return (
    <div>
      <label className="mb-1 block text-sm text-muted-foreground" htmlFor={id}>
        {label} {required && <span className="text-danger">*</span>}
      </label>
      {children}
      {help && (
        <p id={`${id}-ajuda`} className="mt-1 text-xs text-muted-foreground">
          {help}
        </p>
      )}
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}
