import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { MODO_USO, ROLE, type ModoUso } from '@ged/types';

/**
 * Troca do Modo de uso durante a verificação, sempre pela rota da API (`PATCH /modo-uso`).
 * O modo é da instância inteira, então o original fica gravado em disco antes da primeira
 * troca: se a execução for interrompida, a próxima o restaura antes de começar.
 */
export interface ModeApi {
  readonly url: string;
  readonly role: string;
  getMode(): Promise<ModoUso>;
  setMode(mode: ModoUso): Promise<void>;
}

export interface ModeSwitcher {
  ensure(mode: ModoUso): Promise<void>;
  restore(): Promise<void>;
}

interface OriginalMode {
  readonly url: string;
  readonly mode: ModoUso;
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

function readOriginal(file: string): OriginalMode | null {
  if (!existsSync(file)) return null;
  const { url, mode } = JSON.parse(readFileSync(file, 'utf-8')) as Partial<OriginalMode>;
  if (typeof url !== 'string' || (mode !== MODO_USO.RED && mode !== MODO_USO.GED)) {
    throw new Error(`Registro do Modo de uso original ilegível: ${file}`);
  }
  return { url, mode };
}

export function createModeSwitcher(api: ModeApi, file: string): ModeSwitcher {
  function assertCanSwitchBack(): void {
    if (!LOCAL_HOSTS.includes(new URL(api.url).hostname)) {
      throw new Error(`Só troco o Modo de uso de uma API local; esta é ${api.url}.`);
    }
    // GED → RED é só do Super Admin: sem ele, dá para ir e não voltar.
    if (api.role !== ROLE.SUPER_ADMIN) {
      throw new Error(
        'Trocar o Modo de uso exige um Super Admin em SEED_ADMIN_EMAIL. Sem ele, use VISUAL_MODES com o modo atual.',
      );
    }
  }

  return {
    async ensure(mode) {
      const current = await api.getMode();
      if (current === mode) return;
      assertCanSwitchBack();
      if (!existsSync(file)) {
        mkdirSync(path.dirname(file), { recursive: true });
        const original: OriginalMode = { url: api.url, mode: current };
        writeFileSync(file, JSON.stringify(original), 'utf-8');
      }
      await api.setMode(mode);
    },

    async restore() {
      const original = readOriginal(file);
      if (!original) return;
      if (original.url !== api.url) {
        throw new Error(
          `Uma execução anterior deixou ${original.url} sem restaurar o modo ${original.mode}. ` +
            `Rode o harness contra ela ou, se já estiver certa, apague ${file}.`,
        );
      }
      if ((await api.getMode()) !== original.mode) await api.setMode(original.mode);
      rmSync(file);
    },
  };
}
