import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import { cn } from '@/lib/utils';
import type { AppearanceValues } from './appearance-schema';

const FIELDS = [
  { name: 'heroTitle', label: 'Título', maxLength: 200, rows: 1 },
  { name: 'heroSubtitle', label: 'Subtítulo', maxLength: 400, rows: 2 },
  { name: 'footerMessage', label: 'Mensagem do rodapé', maxLength: 400, rows: 2 },
] as const;

const INPUT =
  'w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-ring/30 disabled:opacity-60';

interface Props {
  readonly register: UseFormRegister<AppearanceValues>;
  readonly errors: FieldErrors<AppearanceValues>;
}

export function PortalTextsSection({ register, errors }: Props) {
  return (
    <section aria-labelledby="aparencia-textos" className="space-y-4 border-t border-border pt-6">
      <h3 id="aparencia-textos" className="text-base font-semibold text-foreground">
        Textos
      </h3>
      {FIELDS.map(({ name, label, maxLength, rows }) => {
        const error = errors[name]?.message;
        const props = {
          ...register(name),
          maxLength,
          'aria-invalid': error !== undefined,
          className: cn(INPUT, error && 'border-danger focus:ring-danger'),
        };
        return (
          <label key={name} className="flex flex-col gap-1">
            <span className="text-xs font-medium text-foreground">{label}</span>
            {rows === 1 ? <input type="text" {...props} /> : <textarea rows={rows} {...props} />}
            {error && <span className="text-xs text-danger">{error}</span>}
          </label>
        );
      })}
    </section>
  );
}
