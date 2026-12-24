import type { ComponentProps, ReactNode } from 'react';
import { ArrowLeft, type LucideIcon } from 'lucide-react';
import { Spinner } from '@/components/ui/spinner';

/** Link ou botão só de texto, com 44 px de alvo sem ocupar essa altura na tela. */
export const AUTH_TEXT_ACTION =
  'relative inline-flex cursor-pointer items-center gap-1.5 rounded-control text-sm font-medium text-primary transition-colors after:absolute after:-inset-x-1 after:-inset-y-3 hover:text-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface AuthSubmitProps extends Omit<ComponentProps<'button'>, 'children'> {
  readonly label: string;
  readonly pendingLabel: string;
  readonly isPending: boolean;
  readonly icon?: LucideIcon;
}

export function AuthSubmit({ label, pendingLabel, isPending, icon: Icon, type = 'submit', ...button }: AuthSubmitProps) {
  return (
    <button
      {...button}
      type={type}
      disabled={isPending}
      className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-pill bg-primary px-4 font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-60"
    >
      {isPending ? <Spinner size="sm" /> : Icon && <Icon className="size-5" aria-hidden="true" />}
      {isPending ? pendingLabel : label}
    </button>
  );
}

export function BackToLoginLabel(): ReactNode {
  return (
    <>
      <ArrowLeft className="size-4" aria-hidden="true" />
      Voltar para o login
    </>
  );
}

export function AuthHeading({ title, description }: { readonly title: string; readonly description: string }) {
  return (
    <header className="mb-8">
      <h1 className="text-2xl font-bold text-foreground sm:text-3xl">{title}</h1>
      <p className="mt-2 text-muted-foreground">{description}</p>
    </header>
  );
}
