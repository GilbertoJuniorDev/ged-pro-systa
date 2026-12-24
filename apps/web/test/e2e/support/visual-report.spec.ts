import { buildReport, type CaptureResult } from './visual-report';

function capture(over: Partial<CaptureResult>): CaptureResult {
  return {
    screen: 'home',
    path: '/',
    mode: 'RED',
    width: 375,
    theme: 'light',
    violations: [],
    overflow: null,
    ...over,
  };
}

const contrast = (count: number) => [
  { rule: 'color-contrast', impact: 'serious', help: 'Contraste', count, targets: ['.texto'] },
];

describe('buildReport', () => {
  it('should show one row per screen and mode, with counts in width order', () => {
    const report = buildReport([
      capture({ width: 1440, violations: contrast(3) }),
      capture({ width: 375 }),
      capture({ width: 1440, theme: 'dark' }),
      capture({ width: 375, theme: 'dark', violations: contrast(1) }),
      capture({ width: 375, mode: 'GED', overflow: { px: 120, container: 'main', culprits: ['table'] } }),
    ]);

    expect(report).toContain('| home | `/` | RED | 0/3 | 1/0 | — |');
    expect(report).toContain('| home | `/` | GED | 0/- | -/- | 375: +120px |');
  });

  it('should detail each failure with its capture and selectors', () => {
    const report = buildReport([
      capture({ mode: 'GED', violations: contrast(2), overflow: { px: 8, container: 'html', culprits: ['div.tabela'] } }),
    ]);

    expect(report).toContain('home — GED, 375px, light');
    expect(report).toContain('`.texto`');
    expect(report).toContain('+8px em `html`');
    expect(report).toContain('`div.tabela`');
  });

  it('should list the screens that were not checked, with the reason', () => {
    const report = buildReport(
      [],
      [{ screen: 'documents-documentoid', mode: 'RED', reason: 'Nenhum Documento no banco' }],
    );
    expect(report).toContain('Nenhum Documento no banco');
    expect(report).toContain('documents-documentoid');
  });
});
