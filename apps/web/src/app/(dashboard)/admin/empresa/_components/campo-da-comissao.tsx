import { forwardRef, useId, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  readonly label: string;
  readonly erro: string | undefined;
}

/** Campo de texto com o nome em cima e, embaixo, o que falta corrigir. */
export const CampoDaComissao = forwardRef<HTMLInputElement, Props>(({ label, erro, className, ...input }, ref) => {
  const id = useId();
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-foreground">
        {label}
      </label>
      <input
        {...input}
        ref={ref}
        id={id}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${id}-erro` : undefined}
        className="min-h-11 w-full rounded-control border border-border bg-background px-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring aria-invalid:border-danger md:text-sm"
      />
      {erro && (
        <p id={`${id}-erro`} className="mt-1 text-xs text-danger">
          {erro}
        </p>
      )}
    </div>
  );
});
CampoDaComissao.displayName = 'CampoDaComissao';
