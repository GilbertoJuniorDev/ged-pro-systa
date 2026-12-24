import type { ModoUso } from '@ged/types';
import type { ThemeMode } from '@ged/utils';

import type { ViolationSummary } from './visual-screens';

export interface OverflowSummary {
  /** Quantos px o conteúdo passa da largura do contêiner que rola. */
  readonly px: number;
  readonly container: string;
  /** Elementos que passam da borda direita (amostra). */
  readonly culprits: readonly string[];
}

export interface CaptureResult {
  readonly screen: string;
  readonly path: string;
  readonly mode: ModoUso;
  readonly width: number;
  readonly theme: ThemeMode;
  readonly violations: readonly ViolationSummary[];
  readonly overflow: OverflowSummary | null;
}

export interface SkippedScreen {
  readonly screen: string;
  readonly mode: ModoUso;
  readonly reason: string;
}

export function contrastNodes(capture: CaptureResult): number {
  return capture.violations.reduce((total, violation) => total + violation.count, 0);
}

function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}

function contrastCell(captures: readonly CaptureResult[], widths: number[], theme: ThemeMode): string {
  return widths
    .map((width) => {
      const capture = captures.find((c) => c.width === width && c.theme === theme);
      return capture ? contrastNodes(capture) : '-';
    })
    .join('/');
}

function overflowCell(captures: readonly CaptureResult[], widths: number[]): string {
  const cells = widths.flatMap((width) => {
    const px = Math.max(
      0,
      ...captures.filter((c) => c.width === width).map((c) => c.overflow?.px ?? 0),
    );
    return px > 0 ? [`${width}: +${px}px`] : [];
  });
  return cells.length > 0 ? cells.join(', ') : '—';
}

function failureDetails(capture: CaptureResult): string[] {
  const { screen, mode, width, theme, violations, overflow } = capture;
  if (violations.length === 0 && overflow === null) return [];
  const lines = [`### ${screen} — ${mode}, ${width}px, ${theme}`, ''];
  for (const violation of violations) {
    lines.push(`- **${violation.rule}** (${violation.count}): ${violation.help}`);
    lines.push(...violation.targets.map((target) => `  - \`${target}\``));
  }
  if (overflow) {
    lines.push(`- **rolagem lateral**: +${overflow.px}px em \`${overflow.container}\``);
    lines.push(...overflow.culprits.map((culprit) => `  - \`${culprit}\``));
  }
  return [...lines, ''];
}

/** `report.md`: uma linha por tela e Modo de uso, depois o detalhe de cada falha. */
export function buildReport(
  captures: readonly CaptureResult[],
  skipped: readonly SkippedScreen[] = [],
): string {
  const widths = unique(captures.map((c) => c.width)).sort((a, b) => a - b);
  const rows = unique(captures.map((c) => `${c.screen}\n${c.mode}`)).map((key) => {
    const group = captures.filter((c) => `${c.screen}\n${c.mode}` === key);
    const { screen = '', path = '', mode = '' } = group[0] ?? {};
    const cells = [
      screen,
      `\`${path}\``,
      mode,
      contrastCell(group, widths, 'light'),
      contrastCell(group, widths, 'dark'),
      overflowCell(group, widths),
    ];
    return `| ${cells.join(' | ')} |`;
  });

  const lines = [
    '# Relatório visual',
    '',
    `Contraste: nós com violação em cada largura (${widths.join('/')} px).`,
    '',
    '| Tela | Rota | Modo | Contraste claro | Contraste escuro | Rolagem lateral |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ];
  if (skipped.length > 0) {
    lines.push('## Telas não verificadas', '');
    lines.push(...skipped.map((s) => `- ${s.screen} (${s.mode}): ${s.reason}`), '');
  }
  const details = captures.flatMap(failureDetails);
  if (details.length > 0) lines.push('## Falhas', '', ...details);
  return lines.join('\n');
}
