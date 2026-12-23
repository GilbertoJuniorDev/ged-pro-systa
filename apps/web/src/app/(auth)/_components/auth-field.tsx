'use client';

import { useState, type ComponentProps, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AuthFieldProps extends ComponentProps<'input'> {
  readonly id: string;
  readonly label: string;
  readonly error?: string;
  /** Ação ao lado do rótulo. */
  readonly labelAction?: ReactNode;
  /** Botão dentro do campo, à direita. */
  readonly trailing?: ReactNode;
}

/** Campo das telas de entrada. Texto de 16 px: com menos, o iPhone amplia a página ao focar. */
export function AuthField({ id, label, error, labelAction, trailing, className, ...input }: AuthFieldProps) {
  const errorId = `${id}-error`;

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-x-4">
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {label}
        </label>
        {labelAction}
      </div>
      <div className="relative">
        <input
          {...input}
          id={id}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : errorId}
          className={cn(
            'min-h-12 w-full rounded-control border bg-background px-4 text-base text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:ring-2 disabled:cursor-not-allowed disabled:opacity-50',
            error === undefined ? 'border-border focus:border-ring focus:ring-ring' : 'border-danger focus:ring-danger',
            trailing !== undefined && 'pr-12',
            className,
          )}
        />
        {trailing}
      </div>
      {error !== undefined && (
        <p id={errorId} className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

type PasswordFieldProps = Omit<AuthFieldProps, 'type' | 'trailing' | 'autoComplete'> & {
  /** Diz ao gerenciador de senhas se preenche a senha salva ou oferece uma nova. */
  readonly autoComplete: 'current-password' | 'new-password';
};

export function PasswordField(props: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <AuthField
      {...props}
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
          className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center rounded-control text-muted-foreground transition-colors hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon className="size-5" aria-hidden="true" />
        </button>
      }
    />
  );
}
