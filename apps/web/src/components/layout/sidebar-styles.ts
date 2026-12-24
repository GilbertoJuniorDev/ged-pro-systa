import { cn } from '@/lib/utils';

export const SIDEBAR_FOCUS =
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-highlight';

/** Linha ou botão do menu. O preenchimento fica só na página atual. */
export function navItemClass(isCurrent: boolean, className?: string): string {
  return cn(
    'flex min-h-11 items-center rounded-control font-medium transition-colors duration-(--motion-fast)',
    SIDEBAR_FOCUS,
    isCurrent
      ? 'bg-sidebar-accent text-sidebar-foreground'
      : 'text-sidebar-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground',
    className,
  );
}
