import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { ModoUso } from '@ged/types';

import { createModeSwitcher, type ModeApi } from './visual-mode';

const LOCAL = 'http://localhost:3433';

class FakeApi implements ModeApi {
  readonly changes: ModoUso[] = [];
  constructor(
    public mode: ModoUso,
    readonly role = 'SUPER_ADMIN',
    readonly url = LOCAL,
  ) {}
  getMode = () => Promise.resolve(this.mode);
  setMode = (mode: ModoUso) => {
    this.mode = mode;
    this.changes.push(mode);
    return Promise.resolve();
  };
}

describe('createModeSwitcher', () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'ged-visual-'));
    file = path.join(dir, 'modo.json');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('should restore the original mode after visiting both', async () => {
    const api = new FakeApi('GED');
    const modes = createModeSwitcher(api, file);
    await modes.ensure('RED');
    await modes.ensure('GED');
    await modes.ensure('RED');
    await modes.restore();
    expect(api.mode).toBe('GED');
  });

  it('should not touch the instance when it is already in the mode', async () => {
    const api = new FakeApi('RED');
    const modes = createModeSwitcher(api, file);
    await modes.ensure('RED');
    await modes.restore();
    expect(api.changes).toEqual([]);
  });

  it('should restore, in a later run, the mode left behind by a killed one', async () => {
    const api = new FakeApi('GED');
    await createModeSwitcher(api, file).ensure('RED');

    await createModeSwitcher(api, file).restore();
    expect(api.mode).toBe('GED');
  });

  it('should not apply to one instance the mode recorded for another', async () => {
    await createModeSwitcher(new FakeApi('GED'), file).ensure('RED');

    const other = new FakeApi('RED', 'SUPER_ADMIN', 'http://localhost:3533');
    await expect(createModeSwitcher(other, file).restore()).rejects.toThrow(LOCAL);
    expect(other.changes).toEqual([]);
  });

  it('should refuse before switching when the user could not switch back', async () => {
    const api = new FakeApi('RED', 'ADMIN');
    await expect(createModeSwitcher(api, file).ensure('GED')).rejects.toThrow('Super Admin');
    expect(api.changes).toEqual([]);
  });

  it('should refuse to switch an instance that is not local', async () => {
    const api = new FakeApi('GED', 'SUPER_ADMIN', 'https://ged.exemplo.com.br');
    await expect(createModeSwitcher(api, file).ensure('RED')).rejects.toThrow('local');
    expect(api.changes).toEqual([]);
  });

  it('should keep the record when restoring fails, so that the next run retries', async () => {
    const api = new FakeApi('GED');
    const modes = createModeSwitcher(api, file);
    await modes.ensure('RED');
    const { setMode } = api;
    api.setMode = () => Promise.reject(new Error('API fora do ar'));
    await expect(modes.restore()).rejects.toThrow('API fora do ar');

    api.setMode = setMode;
    await modes.restore();
    expect(api.mode).toBe('GED');
  });
});
