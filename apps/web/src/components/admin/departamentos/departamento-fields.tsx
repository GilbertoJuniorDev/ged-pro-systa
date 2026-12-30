'use client';

import type { ReactNode } from 'react';
import { useController, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import type { ResponsavelDoDepartamentoDto } from '@ged/types';
import { Combobox } from '@/components/ui/combobox';
import { useResponsaveisDeDepartamento } from '@/hooks/use-departments';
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
  /** Já há Arquivo no departamento: a sigla aparece, mas não muda. */
  readonly siglaBloqueada?: boolean;
  /** O gravado, que pode já não estar entre as opções. */
  readonly responsavel?: ResponsavelDoDepartamentoDto | null;
}

/** Campos do cadastro de departamento, os mesmos ao criar e ao editar. */
export function DepartamentoFields({
  register,
  control,
  errors,
  siglaHelp,
  siglaBloqueada = false,
  responsavel = null,
}: DepartamentoFieldsProps) {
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
          readOnly={siglaBloqueada}
          aria-describedby="departamento-sigla-ajuda"
          className={cn(CONTROL, 'uppercase placeholder:normal-case', siglaBloqueada && 'bg-muted text-muted-foreground')}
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
      <ResponsavelField control={control} atual={responsavel} />
      <DepartamentoIdentidade control={control} />
    </>
  );
}

const SEM_RESPONSAVEL = { value: '', label: 'Sem responsável' };

interface ResponsavelFieldProps {
  readonly control: Control<DepartamentoFormData>;
  readonly atual: ResponsavelDoDepartamentoDto | null;
}

function ResponsavelField({ control, atual }: ResponsavelFieldProps) {
  const { field } = useController({ control, name: 'responsavelId' });
  const { data: pessoas = [] } = useResponsaveisDeDepartamento();
  const opcoes = pessoas.map(({ id, nome }) => ({ value: id, label: nome }));
  // Desativado depois de indicado: continua a aparecer até ser trocado.
  if (atual && !opcoes.some(({ value }) => value === atual.id)) {
    opcoes.push({ value: atual.id, label: atual.ativo ? atual.nome : `${atual.nome} (inativo)` });
  }

  return (
    <Field id="departamento-responsavel" label="Responsável" help="Só identifica quem responde por ele: não dá permissão.">
      <Combobox
        id="departamento-responsavel"
        value={field.value ?? ''}
        onValueChange={(value) => field.onChange(value || null)}
        options={[SEM_RESPONSAVEL, ...opcoes]}
        searchPlaceholder="Buscar pessoa…"
      />
    </Field>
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
