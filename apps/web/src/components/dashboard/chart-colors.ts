import { tokenVar } from '@/lib/theme-style';

/**
 * Cores do Recharts: `fill` e `stroke` não aceitam classes do Tailwind. Tudo sai dos tokens
 * (ADR 0002), então acompanha Paleta × Tema sem nenhum hex. A série usa a primária, que a derivação
 * já ajusta para contrastar com o cartão em qualquer Paleta.
 */
export const CHART_COLORS = {
  series: tokenVar('primary'),
  /** Fundo do cartão: separa o ponto ativo da linha. */
  surface: tokenVar('surface'),
  grid: tokenVar('border'),
  axis: tokenVar('muted-foreground'),
  value: tokenVar('foreground'),
  tooltipBg: tokenVar('surface-elevated'),
  tooltipBorder: tokenVar('border'),
  tooltipText: tokenVar('foreground'),
} as const;
