'use client';

import { z } from 'zod';
import { formatCnpj, formatCpf, isValidCnpj, isValidCpf } from '@ged/utils';

export interface InteressadoValue {
  readonly interessadoNome: string;
  readonly interessadoDocumento: string;
}

export function somenteDigitos(valor: string): string {
  return valor.replace(/\D/g, '');
}

// Espelha a API: nome opcional (mín. 2), CPF/CNPJ opcional mas válido e só com o nome.
export function refinarInteressado(val: InteressadoValue, ctx: z.RefinementCtx): void {
  const nome = val.interessadoNome.trim();
  if (nome !== '' && nome.length < 2) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interessadoNome'], message: 'Mínimo 2 caracteres' });
  }
  const digitos = somenteDigitos(val.interessadoDocumento);
  if (digitos === '') return;
  if (!isValidCpf(digitos) && !isValidCnpj(digitos)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interessadoDocumento'], message: 'CPF/CNPJ inválido' });
  }
  if (nome === '') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['interessadoNome'],
      message: 'Informe o nome do Interessado',
    });
  }
}

export const interessadoSchema = z
  .object({
    interessadoNome: z.string().max(200, 'Máximo 200 caracteres'),
    interessadoDocumento: z.string(),
  })
  .superRefine(refinarInteressado);

/** Valores do formulário a partir do que a API devolve (CPF/CNPJ só dígitos). */
export function interessadoDoDto(dto: {
  readonly interessadoNome: string | null;
  readonly interessadoDocumento: string | null;
}): InteressadoValue {
  return {
    interessadoNome: dto.interessadoNome ?? '',
    interessadoDocumento: dto.interessadoDocumento ? mascararCpfCnpj(dto.interessadoDocumento) : '',
  };
}

// Máscara enquanto digita: até 11 dígitos é CPF, acima disso CNPJ.
export function mascararCpfCnpj(valor: string): string {
  const digitos = somenteDigitos(valor);
  return digitos.length <= 11 ? formatCpf(digitos) : formatCnpj(digitos);
}

const INPUT_CLASS =
  'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring';

interface Props {
  readonly value: InteressadoValue;
  readonly onChange: (value: InteressadoValue) => void;
  readonly errors?: Partial<Record<keyof InteressadoValue, string>>;
}

/** Interessado (nome + CPF/CNPJ opcional) de um Documento ou Dossiê. */
export function InteressadoFields({ value, onChange, errors = {} }: Props) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="interessadoNome">
          Interessado
        </label>
        <input
          id="interessadoNome"
          value={value.interessadoNome}
          onChange={(e) => onChange({ ...value, interessadoNome: e.target.value })}
          placeholder="Nome da pessoa ou empresa"
          className={INPUT_CLASS}
        />
        {errors.interessadoNome && <p className="text-danger text-xs mt-1">{errors.interessadoNome}</p>}
      </div>
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="interessadoDocumento">
          CPF/CNPJ do Interessado
        </label>
        <input
          id="interessadoDocumento"
          value={value.interessadoDocumento}
          onChange={(e) =>
            onChange({ ...value, interessadoDocumento: mascararCpfCnpj(e.target.value) })
          }
          inputMode="numeric"
          placeholder="Opcional"
          className={INPUT_CLASS}
        />
        {errors.interessadoDocumento && (
          <p className="text-danger text-xs mt-1">{errors.interessadoDocumento}</p>
        )}
      </div>
    </div>
  );
}
