'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** Semantic tone of the KPI icon chip (ADR 0002 tokens — follows Paleta × Tema). */
export type StatCardTone = 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'info';

export interface StatCardProps {
  readonly title: string;
  readonly value: string | number;
  /** Complemento do valor, menor: "de 1 TB". */
  readonly suffix?: string;
  readonly icon: LucideIcon;
  readonly tone: StatCardTone;
  readonly hint?: string;
  /** Atalho para a lista que o número conta; o cartão inteiro vira alvo dele. */
  readonly action?: { readonly href: string; readonly label: string };
  /** Entre o valor e a legenda. */
  readonly children?: ReactNode;
}

// The chip holds only a decorative icon (aria-hidden), so a /10 tint is fine here.
const TONE_CHIP: Record<StatCardTone, string> = {
  primary: 'bg-primary-soft text-primary',
  secondary: 'bg-secondary/10 text-secondary',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  danger: 'bg-danger/10 text-danger',
  info: 'bg-info/10 text-info',
};

/** KPI card: glass surface, colored icon chip, bold value and an optional shortcut to its list. */
export function StatCard({
  title,
  value,
  suffix,
  icon: Icon,
  tone,
  hint,
  action,
  children,
}: StatCardProps) {
  return (
    <div className="relative flex h-full flex-col rounded-card border border-border glass p-5 shadow-sm transition-shadow hover:shadow-lg">
      <div className="mb-3 flex items-center gap-3">
        <div className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${TONE_CHIP[tone]}`}>
          <Icon className="size-5" strokeWidth={1.5} aria-hidden="true" />
        </div>
        <p className="min-w-0 text-sm font-medium break-words text-muted-foreground">{title}</p>
      </div>
      <p className="text-3xl font-bold text-foreground tabular-nums">
        {typeof value === 'number' ? value.toLocaleString('pt-BR') : value}
        {suffix !== undefined && (
          <span className="text-base font-medium whitespace-nowrap text-muted-foreground"> {suffix}</span>
        )}
      </p>
      {children}
      {hint !== undefined && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {action && (
        <Link
          href={action.href}
          aria-label={`${action.label}: ${title}`}
          className="mt-auto self-start rounded-card pt-3 text-sm font-medium text-primary after:absolute after:inset-0 after:rounded-card hover:underline focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}
