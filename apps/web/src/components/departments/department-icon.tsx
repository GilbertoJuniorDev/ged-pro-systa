import { Building2 } from 'lucide-react';
import type { DepartmentDto } from '@ged/types';
import { cn } from '@/lib/utils';
import { COLOR_CLASSES, ICON_OPTIONS } from './department-options';

const SIZES = {
  sm: { box: 'size-8', icon: 'size-4' },
  md: { box: 'size-9', icon: 'size-5' },
  lg: { box: 'size-14 rounded-card', icon: 'size-7' },
} as const;

interface DepartmentIconProps {
  /** Sem ícone ou cor, ou sem departamento, usa os neutros. */
  readonly department?: Partial<Pick<DepartmentDto, 'icone' | 'cor'>> | null;
  readonly size?: keyof typeof SIZES;
  readonly className?: string;
}

/** Ícone do departamento na sua cor. É decorativo: o nome vai sempre escrito ao lado. */
export function DepartmentIcon({ department, size = 'md', className }: DepartmentIconProps) {
  // Um valor desconhecido (versão mais nova da API) cai no neutro.
  const icone = department?.icone;
  const cor = department?.cor;
  const Icon = icone && Object.hasOwn(ICON_OPTIONS, icone) ? ICON_OPTIONS[icone].Icon : Building2;
  const colorClass = cor && Object.hasOwn(COLOR_CLASSES, cor) ? COLOR_CLASSES[cor] : undefined;

  return (
    <span
      aria-hidden="true"
      data-icone={icone ?? 'neutro'}
      data-cor={cor ?? 'neutra'}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-control',
        SIZES[size].box,
        colorClass ? [colorClass, 'text-department-foreground'] : 'bg-foreground/10 text-foreground',
        className,
      )}
    >
      <Icon className={SIZES[size].icon} />
    </span>
  );
}
