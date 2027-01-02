import type { UseFormRegisterReturn } from 'react-hook-form';
import { cn } from '@/lib/utils';
import { LABEL_CLASS } from '@/components/ui/form-styles';

const INPUT_CLASS =
  'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring';
const ERROR_CLASS = 'border-danger focus:ring-danger';

interface Props {
  /** Ausente quando cada documento tem o próprio nome. */
  readonly nome?: UseFormRegisterReturn;
  readonly descricao: UseFormRegisterReturn;
  readonly errors: { readonly nome?: string; readonly descricao?: string };
  readonly exemploNome: string;
  readonly exemploDescricao: string;
}

/** Nome e descrição de um Arquivo, Dossiê ou Documento. */
export function NomeDescricaoFields({ nome, descricao, errors, exemploNome, exemploDescricao }: Props) {
  return (
    <>
      {nome && (
        <div>
          <label className={LABEL_CLASS} htmlFor="nome">
            Nome <span className="text-danger">*</span>
          </label>
          <input
            id="nome"
            {...nome}
            placeholder={exemploNome}
            aria-invalid={!!errors.nome}
            aria-describedby={errors.nome && 'nome-erro'}
            className={cn(INPUT_CLASS, errors.nome && ERROR_CLASS)}
          />
          {errors.nome && (
            <p id="nome-erro" className="mt-1 text-xs text-danger">
              {errors.nome}
            </p>
          )}
        </div>
      )}
      <div>
        <label className={LABEL_CLASS} htmlFor="descricao">
          Descrição
        </label>
        <textarea
          id="descricao"
          {...descricao}
          rows={2}
          placeholder={exemploDescricao}
          aria-invalid={!!errors.descricao}
          aria-describedby={errors.descricao && 'descricao-erro'}
          className={cn(INPUT_CLASS, 'resize-none', errors.descricao && ERROR_CLASS)}
        />
        {errors.descricao && (
          <p id="descricao-erro" className="mt-1 text-xs text-danger">
            {errors.descricao}
          </p>
        )}
      </div>
    </>
  );
}
