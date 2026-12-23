import type { ReactNode } from 'react';
import { COPYRIGHT_NOTICE } from '@ged/types';
import { Logo } from '@/components/branding/logo';
import { cn } from '@/lib/utils';

interface AuthShellProps {
  readonly children: ReactNode;
  /** `BrandPanel`, ao lado do cartão a partir de 1024 px. Sem ele, o cartão fica no centro. */
  readonly panel?: ReactNode;
}

/**
 * Moldura das telas de entrada (login, nova senha e sessão expirada). Todo texto fica no cartão de
 * vidro ou no painel da marca, os dois fundos em que o contraste é provado com qualquer Paleta.
 */
export function AuthShell({ children, panel }: AuthShellProps) {
  return (
    <div className="relative isolate flex min-h-dvh bg-canvas">
      {/* Cores puras da Paleta: só atrás do cartão, sem texto direto por cima. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-24 -top-24 size-80 rounded-pill bg-brand-gradient-vivid sm:size-96" />
        <div
          className={cn(
            'absolute -bottom-32 left-1/4 size-80 rounded-pill bg-brand-gradient-vivid sm:size-96',
            panel ? 'lg:left-[8%]' : 'lg:left-1/2',
          )}
        />
      </div>

      {/* `m-auto` no cartão, e não centralizar aqui: numa janela baixa (teclado aberto) o topo continua alcançável. */}
      <div className="flex min-w-0 flex-1 p-4 sm:p-8">
        <div className="glass m-auto flex w-full max-w-md animate-fade-in flex-col rounded-dialog border border-border p-6 shadow-lg sm:p-10">
          <Logo scope="system" />
          <main className="py-8 sm:py-10">{children}</main>
          <footer className="text-xs text-muted-foreground">{COPYRIGHT_NOTICE}</footer>
        </div>
      </div>

      {panel && <div className="hidden min-w-0 flex-[1.2] py-4 pr-4 lg:flex">{panel}</div>}
    </div>
  );
}
