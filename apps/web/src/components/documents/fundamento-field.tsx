'use client';

import { FUNDAMENTO, FUNDAMENTO_LABEL, FUNDAMENTO_TEXTO_MAX, type Fundamento } from '@/types';
import { cn } from '@/lib/utils';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { ERROR_CLASS, INPUT_CLASS, LABEL_CLASS } from '@/components/ui/form-styles';
import type { FundamentoValue } from './fundamento';

const OPCOES: readonly ComboboxOption[] = Object.values(FUNDAMENTO).map((value) => ({
  value,
  label: FUNDAMENTO_LABEL[value],
}));

function isFundamento(value: string): value is Fundamento {
  return Object.values<string>(FUNDAMENTO).includes(value);
}

interface Props {
  readonly value: FundamentoValue;
  readonly onChange: (value: FundamentoValue) => void;
  readonly errors?: { readonly fundamento?: string; readonly fundamentoTexto?: string };
}

/** Por que o Documento é Restrito ou Sigiloso. "Outro" pede o motivo por escrito. */
export function FundamentoField({ value: { fundamento, fundamentoTexto }, onChange, errors = {} }: Props) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="min-w-0">
        <label htmlFor="fundamento" className={LABEL_CLASS}>
          Fundamento <span className="text-danger">*</span>
        </label>
        <Combobox
          id="fundamento"
          value={fundamento}
          onValueChange={(escolhido) => {
            if (isFundamento(escolhido)) onChange({ fundamento: escolhido, fundamentoTexto });
          }}
          options={OPCOES}
          placeholder="Selecione o Fundamento"
          error={!!errors.fundamento}
        />
        {errors.fundamento ? (
          <p className={ERROR_CLASS}>{errors.fundamento}</p>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">Por que este nível de acesso.</p>
        )}
      </div>
      {fundamento === FUNDAMENTO.OUTRO && (
        <div className="min-w-0">
          <label htmlFor="fundamentoTexto" className={LABEL_CLASS}>
            Qual Fundamento <span className="text-danger">*</span>
          </label>
          <input
            id="fundamentoTexto"
            value={fundamentoTexto}
            onChange={(e) => onChange({ fundamento, fundamentoTexto: e.target.value })}
            maxLength={FUNDAMENTO_TEXTO_MAX}
            aria-invalid={!!errors.fundamentoTexto}
            aria-describedby={errors.fundamentoTexto && 'fundamentoTexto-erro'}
            className={cn(INPUT_CLASS, errors.fundamentoTexto && 'border-danger focus:ring-danger')}
          />
          {errors.fundamentoTexto && (
            <p id="fundamentoTexto-erro" className={ERROR_CLASS}>
              {errors.fundamentoTexto}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
