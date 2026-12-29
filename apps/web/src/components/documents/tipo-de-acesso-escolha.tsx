import { useId } from 'react';
import { Check } from 'lucide-react';
import { TIPO_DE_ACESSO, TIPO_DE_ACESSO_ROTULO, type TipoDeAcesso } from '@ged/types';

interface Props {
  readonly departamento: string;
  readonly value: TipoDeAcesso;
  readonly onChange: (tipo: TipoDeAcesso) => void;
}

/** Leitura ou Edição, para um departamento adicional. */
export function TipoDeAcessoEscolha({ departamento, value, onChange }: Props) {
  const nome = useId();

  return (
    <fieldset className="flex shrink-0 rounded-control border border-border p-0.5">
      <legend className="sr-only">{`Tipo de acesso de ${departamento}`}</legend>
      {Object.values(TIPO_DE_ACESSO).map((tipo) => (
        <label key={tipo} className="relative block cursor-pointer">
          <input
            type="radio"
            name={nome}
            checked={value === tipo}
            onChange={() => onChange(tipo)}
            className="peer absolute inset-0 size-full cursor-pointer opacity-0"
          />
          <span className="flex min-h-9 items-center gap-1.5 rounded-control px-3 text-sm text-muted-foreground transition-colors peer-checked:bg-primary-soft peer-checked:font-medium peer-checked:text-primary peer-hover:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring max-md:min-h-11">
            {value === tipo && <Check className="size-3.5" aria-hidden="true" />}
            {TIPO_DE_ACESSO_ROTULO[tipo]}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
