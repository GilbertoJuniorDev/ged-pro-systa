import { readdirSync } from 'node:fs';
import path from 'node:path';

import {
  captureFileName,
  resolvePath,
  SCREENS,
  selectScreens,
  summarizeViolations,
} from './visual-screens';

const APP_DIR = path.resolve(__dirname, '../../../src/app');

/** Rotas do App Router (`page.tsx`), sem route groups e com `[id]` normalizado. */
function appRoutes(dir = APP_DIR, route = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isFile()) return entry.name === 'page.tsx' ? [route || '/'] : [];
    const segment = /^\(.+\)$/.test(entry.name) ? '' : `/${entry.name.replace(/^\[.+\]$/, '[]')}`;
    return appRoutes(path.join(dir, entry.name), route + segment);
  });
}

describe('SCREENS', () => {
  it('should cover every page of the app', () => {
    const covered = new Set(
      SCREENS.map((s) => (s.path.split('?')[0] ?? '').replace(/\[[^\]]+\]/g, '[]')),
    );
    expect(appRoutes().filter((route) => !covered.has(route))).toEqual([]);
  });

  it('should give each screen its own name', () => {
    const names = SCREENS.map((s) => s.name);
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });
});

describe('selectScreens', () => {
  it('should select every screen when there is no filter', () => {
    expect(selectScreens(undefined)).toEqual(SCREENS);
    expect(selectScreens(' ')).toEqual(SCREENS);
  });

  it('should pick the listed routes and know which ones need login', () => {
    const picked = selectScreens(' /login , /,/portal,/documents/[documentoId]');
    expect(picked.map((s) => [s.name, s.requiresAuth])).toEqual([
      ['login', false],
      ['home', true],
      ['portal', false],
      ['documents-documentoid', true],
    ]);
  });

  it('should expand a trailing * and not repeat a screen', () => {
    const picked = selectScreens('/admin/users*,/admin/users').map((s) => s.path);
    expect(picked).toEqual(['/admin/users', '/admin/users/new', '/admin/users/[usuarioId]']);
  });

  it('should accept a route outside the catalogue', () => {
    expect(selectScreens('/documents?view=avulsos&page=2')).toEqual([
      { name: 'documents-view-avulsos-page-2', path: '/documents?view=avulsos&page=2', requiresAuth: true },
    ]);
  });

  it('should reject a route without a leading slash or a pattern that matches nothing', () => {
    expect(() => selectScreens('C:/Program Files/Git/')).toThrow(/MSYS_NO_PATHCONV/);
    expect(() => selectScreens('/nao-existe*')).toThrow('/nao-existe*');
  });
});

describe('resolvePath', () => {
  it('should replace placeholders with the ids found', () => {
    expect(resolvePath('/documents?arquivo=[arquivoId]&dossie=[dossieId]', { arquivoId: 'a1', dossieId: 'd1' })).toEqual({
      path: '/documents?arquivo=a1&dossie=d1',
      missing: [],
    });
  });

  it('should tell which item is missing', () => {
    expect(resolvePath('/documents/[documentoId]', {}).missing).toEqual(['documentoId']);
  });
});

describe('captureFileName', () => {
  it('should identify screen, mode, width and theme', () => {
    expect(captureFileName({ screen: 'home', mode: 'RED', width: 375, theme: 'dark' })).toBe(
      'home--red--375--dark.png',
    );
  });
});

describe('summarizeViolations', () => {
  it('should count nodes per rule and list the targets', () => {
    const summary = summarizeViolations([
      {
        id: 'color-contrast',
        impact: 'serious',
        help: 'Elements must meet minimum color contrast ratio thresholds',
        nodes: [{ target: ['.a'] }, { target: ['#b', 'span'] }],
      },
    ]);

    expect(summary).toEqual([
      {
        rule: 'color-contrast',
        impact: 'serious',
        help: 'Elements must meet minimum color contrast ratio thresholds',
        count: 2,
        targets: ['.a', '#b span'],
      },
    ]);
  });

  it('should return an empty list without violations', () => {
    expect(summarizeViolations([])).toEqual([]);
  });
});
