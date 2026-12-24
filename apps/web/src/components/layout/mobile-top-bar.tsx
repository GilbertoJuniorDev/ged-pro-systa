import { Menu } from 'lucide-react';
import { PRODUCT_NAME } from '@ged/types';

interface MobileTopBarProps {
  readonly onOpenMenu: () => void;
  readonly isMenuOpen: boolean;
}

export function MobileTopBar({ onOpenMenu, isMenuOpen }: MobileTopBarProps) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-surface px-2 lg:hidden">
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Abrir menu"
        aria-haspopup="dialog"
        aria-expanded={isMenuOpen}
        className="flex size-11 cursor-pointer items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>
      <span className="font-heading text-lg font-bold tracking-tight text-primary">{PRODUCT_NAME}</span>
    </header>
  );
}
