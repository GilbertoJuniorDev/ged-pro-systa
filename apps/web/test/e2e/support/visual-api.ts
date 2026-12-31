import type { APIRequestContext } from '@playwright/test';

import type { AuthTokensResponse, MeResponseDto, ModoUsoDto } from '@ged/types';

import { ADMIN_EMAIL, ADMIN_PASSWORD } from './login';
import type { ModeApi } from './visual-mode';
import type { ItemIds } from './visual-screens';

/** Cliente mínimo da API para o harness: login, Modo de uso e descoberta de itens. */
export interface VisualApi extends ModeApi {
  findItems(): Promise<ItemIds>;
}

export const API_URL = (
  process.env['API_INTERNAL_URL'] ??
  process.env['NEXT_PUBLIC_API_URL'] ??
  'http://localhost:3333'
).replace(/\/$/, '');

const REQUEST_TIMEOUT_MS = 30_000;

async function request<T>(
  method: string,
  path: string,
  options: { readonly token?: string; readonly body?: unknown } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API_URL + path, {
      method,
      headers: {
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
        ...(options.body ? { 'content-type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(`A API em ${API_URL} não respondeu a ${method} ${path}.`, { cause: error });
  }
  const json = (await response.json().catch(() => null)) as {
    data?: T;
    error?: { message?: string };
  } | null;
  if (!response.ok || json?.data === undefined) {
    const reason = json?.error?.message ?? 'resposta inesperada';
    throw new Error(`${method} ${path} na API: ${response.status} ${reason}`);
  }
  return json.data;
}

interface Item {
  readonly id: string;
}
interface Page<T> {
  readonly data: readonly T[];
}

/** Prefere um item que preencha mais a tela; sem ele, serve qualquer um. */
function choose<T extends Item>(items: readonly T[], richer: (item: T) => boolean): string | undefined {
  return (items.find(richer) ?? items[0])?.id;
}

interface Credentials {
  readonly token: string;
  readonly userId: string;
  readonly superAdmin: boolean;
  /** Departamento ativo da sessão; a reserva por login não tem um. */
  readonly departmentId?: string;
}

/**
 * Credenciais da sessão web já aberta. A API limita as tentativas de login por minuto, então
 * a execução inteira usa um login só; a própria sessão renova o token quando ele vence.
 */
async function fromSession(web: APIRequestContext): Promise<Credentials> {
  const session = (await (await web.get('/api/auth/session')).json()) as {
    error?: string;
    user?: {
      sub?: string;
      superAdmin?: boolean;
      accessToken?: string;
      departamentoAtivo?: { id: string } | null;
    };
  } | null;
  const { sub, superAdmin = false, accessToken, departamentoAtivo } = session?.user ?? {};
  if (session?.error || !sub || !accessToken) throw new Error('A sessão web não vale mais.');
  return { token: accessToken, userId: sub, superAdmin, departmentId: departamentoAtivo?.id };
}

/** Reserva para quando a sessão se perdeu (ex.: worker morto antes de gravar o cookie novo). */
async function fromLogin(): Promise<Credentials> {
  const { accessToken, user } = await request<AuthTokensResponse>('POST', '/auth/login', {
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  const { superAdmin } = await request<MeResponseDto>('GET', '/auth/me', { token: accessToken });
  return { token: accessToken, userId: user.id, superAdmin };
}

export async function connectApi(web: APIRequestContext): Promise<VisualApi> {
  const { token, userId, superAdmin, departmentId } = await fromSession(web).catch(fromLogin);

  return {
    url: API_URL,
    superAdmin,
    getMode: async () => (await request<ModoUsoDto>('GET', '/modo-uso', { token })).modoUso,
    setMode: async (modoUso) => {
      await request<ModoUsoDto>('PATCH', '/modo-uso', { token, body: { modoUso } });
    },
    findItems: async () => {
      // Só itens do Departamento ativo: os de outro abririam um aviso no lugar da lista.
      const departamentoId =
        departmentId ?? (await request<MeResponseDto>('GET', '/auth/me', { token })).departamentos[0]?.id;
      const lista = `limit=100&departamentoId=${departamentoId ?? ''}`;
      const [documentos, arquivos, dossies, usuarios, listagens] = await Promise.all([
        request<Page<Item & { dossieId?: string | null }>>('GET', `/documents?${lista}`, { token }),
        request<Page<Item & { dossiesCount?: number }>>('GET', `/arquivos?${lista}`, { token }),
        request<Page<Item>>('GET', `/dossies?${lista}`, { token }),
        request<readonly Item[]>('GET', '/users', { token }),
        // No RED a Eliminação não existe: a tela dela só fica sem item.
        request<Page<Item>>('GET', `/eliminacao/listagens?${lista}`, { token }).catch(() => ({ data: [] })),
      ]);
      const documento = documentos.data.find((d) => d.dossieId) ?? documentos.data[0];
      return {
        documentoId: documento?.id,
        arquivoId: choose(arquivos.data, (a) => (a.dossiesCount ?? 0) > 0),
        // O Dossiê do Documento escolhido: assim a tela dele nunca sai vazia.
        dossieId: documento?.dossieId ?? dossies.data[0]?.id,
        // O próprio admin sempre existe; outro usuário mostra também os vínculos.
        usuarioId: choose(usuarios, (u) => u.id !== userId),
        listagemId: listagens.data[0]?.id,
      };
    },
  };
}
