import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';

const ACCESS_MODE_OPTIONS = [
  {
    key: 'livre',
    label: 'Livre acesso',
    description: 'Qualquer visitante do portal pode baixar sem se identificar.',
    exigeCadastro: false,
  },
  {
    key: 'identificado',
    label: 'Acesso identificado',
    description: 'O visitante precisa se cadastrar antes de baixar.',
    exigeCadastro: true,
  },
] as const;

interface Value {
  readonly exigeCadastro: boolean;
  readonly destaque: boolean;
}

interface Props {
  readonly value: Value;
  readonly onChange: (value: Value) => void;
}

/** O Documento Público no portal: como se baixa e se aparece em destaque. */
export function PublicoFields({ value, onChange }: Props) {
  return (
    <div className="space-y-3">
      <div>
        <span className="mb-1.5 block text-sm text-muted-foreground">
          Acesso ao documento no portal público
        </span>
        <div role="radiogroup" aria-label="Acesso ao documento no portal público" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {ACCESS_MODE_OPTIONS.map((option) => {
            const isSelected = value.exigeCadastro === option.exigeCadastro;
            return (
              <button
                key={option.key}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onChange({ ...value, exigeCadastro: option.exigeCadastro })}
                className={cn(
                  'flex flex-col items-start gap-0.5 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors',
                  isSelected
                    ? 'border-primary/40 bg-primary-soft text-primary'
                    : 'border-border text-muted-foreground hover:border-muted-foreground',
                )}
              >
                <span className="font-medium">{option.label}</span>
                <span className="text-xs">{option.description}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="confidentiality-destaque"
          checked={value.destaque}
          onChange={(e) => onChange({ ...value, destaque: e.target.checked })}
        />
        <label htmlFor="confidentiality-destaque" className="cursor-pointer text-sm text-muted-foreground">
          Exibir no portal público como destaque
        </label>
      </div>
    </div>
  );
}
