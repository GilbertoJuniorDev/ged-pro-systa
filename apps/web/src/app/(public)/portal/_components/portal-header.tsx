import Link from 'next/link';
import { Logo } from '@/components/branding/logo';

export function PortalHeader() {
  return (
    <header className="glass sticky top-0 z-40 border-b border-border">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/portal" className="flex min-w-0 flex-col gap-1">
          <Logo scope="portal" />
          <span className="text-[11px] font-medium uppercase leading-none tracking-wider text-muted-foreground">
            Portal Público
          </span>
        </Link>

        <Link
          href="/login"
          className="flex min-h-11 shrink-0 items-center rounded-pill border border-border px-4 text-sm font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
        >
          Área restrita
        </Link>
      </div>
    </header>
  );
}
