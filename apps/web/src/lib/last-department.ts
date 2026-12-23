/**
 * Último departamento usado neste dispositivo, por usuário. Fica no navegador e vai junto no
 * login, porque só depois dele se sabe quem entrou. Guarda só ids: nada que identifique a pessoa.
 * Quem decide se o departamento ainda vale é a sessão (`selectDepartment`).
 */
const STORAGE_KEY = 'ged:ultimo-departamento';
const MAX_USERS = 50;

type Entry = readonly [userId: string, departmentId: string];

function isEntry(value: unknown): value is Entry {
  return Array.isArray(value) && typeof value[0] === 'string' && typeof value[1] === 'string';
}

function parse(raw: unknown): readonly Entry[] {
  if (typeof raw !== 'string') return [];
  try {
    const entries: unknown = JSON.parse(raw);
    return Array.isArray(entries) ? entries.filter(isEntry) : [];
  } catch {
    return [];
  }
}

/** O texto guardado, para o login enviar. Vazio sem nada guardado ou com o armazenamento bloqueado. */
export function rememberedDepartments(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

/** O departamento que este usuário usou por último, lido do texto que o login enviou. */
export function rememberedDepartmentOf(raw: unknown, userId: string): string | undefined {
  return parse(raw).find(([id]) => id === userId)?.[1];
}

export function rememberDepartment(userId: string, departmentId: string): void {
  const others = parse(rememberedDepartments()).filter(([id]) => id !== userId);
  const entries: readonly Entry[] = [[userId, departmentId], ...others];
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_USERS)));
  } catch {
    // Sem armazenamento, a pessoa escolhe de novo no próximo login.
  }
}
