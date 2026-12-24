import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';

interface NavIconProps {
  readonly paths: readonly string[];
  readonly size?: 'sm' | 'md';
  readonly isActive?: boolean;
  readonly isPending?: boolean;
}

/** Ícone de um item do menu; vira indicador de espera enquanto a página do item carrega. */
export function NavIcon({ paths, size = 'md', isActive = false, isPending = false }: NavIconProps) {
  if (isPending) return <Spinner size={size} className="shrink-0 text-sidebar-highlight" />;
  return (
    <svg
      className={cn('shrink-0', size === 'sm' ? 'size-4' : 'size-5', isActive && 'text-sidebar-highlight')}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      {paths.map((d) => (
        <path key={d} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={d} />
      ))}
    </svg>
  );
}
