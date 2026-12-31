import type { APIRequestContext, APIResponse, BrowserContext } from '@playwright/test';
import type { DepartmentListItemDto, PaginatedResult } from '@ged/types';

/** O corpo de um pedido à API: JSON (`data`) ou formulário com ficheiros (`multipart`). */
export interface CorpoDoPedido {
  readonly data?: unknown;
  readonly multipart?: Record<
    string,
    string | { readonly name: string; readonly mimeType: string; readonly buffer: Buffer }
  >;
}

interface Pedido extends CorpoDoPedido {
  readonly method: string;
  readonly token?: string;
  readonly headers?: Readonly<Record<string, string>>;
}

/** Pede à API e devolve a resposta como veio, para o teste que verifica a recusa. */
export function chamarApi(
  request: APIRequestContext,
  url: string,
  { method, token, headers, ...corpo }: Pedido,
): Promise<APIResponse> {
  return request.fetch(url, {
    method,
    headers: { ...headers, ...(token && { authorization: `Bearer ${token}` }) },
    ...corpo,
  });
}

/** Pede à API e devolve o `data` da resposta (`undefined` num 204). Falha se ela recusar. */
export async function pedirApi<T>(request: APIRequestContext, url: string, pedido: Pedido): Promise<T> {
  const resposta = await chamarApi(request, url, pedido);
  if (!resposta.ok()) {
    throw new Error(`${pedido.method} ${url}: ${resposta.status()} ${await resposta.text()}`);
  }
  if (resposta.status() === 204) return undefined as T;
  return ((await resposta.json()) as { data: T }).data;
}

/** Os itens de uma lista do Acervo em todos os departamentos: a API lista um por vez. */
export async function deTodosOsDepartamentos<T extends { readonly id: string }>(
  pedir: <R>(rota: string) => Promise<R>,
  rota: string,
  filtros = '',
): Promise<readonly T[]> {
  const itens = new Map<string, T>();
  for (const { id, isActive } of await pedir<readonly DepartmentListItemDto[]>('/departments')) {
    if (!isActive) continue;
    const { data } = await pedir<PaginatedResult<T>>(`${rota}?departamentoId=${id}&limit=100${filtros}`);
    for (const item of data) itens.set(item.id, item);
  }
  return [...itens.values()];
}

/** O Departamento ativo da sessão web aberta neste contexto. */
export async function departamentoDaSessao(context: BrowserContext): Promise<string> {
  const sessao = (await (await context.request.get('/api/auth/session')).json()) as {
    user?: { departamentoAtivo?: { id: string } | null };
  } | null;
  const id = sessao?.user?.departamentoAtivo?.id;
  if (!id) throw new Error('A sessão web deste contexto não está em um departamento.');
  return id;
}

/** Até quando a API aceita este token, em ms, e por quanto tempo foi emitido, em segundos. */
export function validadeDoToken(token: string): { readonly venceEm: number; readonly duracao: number } {
  const conteudo = Buffer.from(token.split('.')[1] ?? '', 'base64url').toString();
  const { iat, exp } = JSON.parse(conteudo) as { iat: number; exp: number };
  return { venceEm: exp * 1000, duracao: exp - iat };
}

/** A sessão web conta a validade desde que recebeu o token: só o dá por vencido pouco depois da API. */
export const FOLGA_DA_SESSAO_MS = 3_000;

/** O token da sessão web aberta neste contexto; ela mesma o renova quando vence. */
export async function tokenDaSessao(context: BrowserContext): Promise<string> {
  const token = await tokenEmMaos(context);
  const falta = validadeDoToken(token).venceEm - Date.now();
  if (falta > 1_000) return token;
  await new Promise((segue) => setTimeout(segue, falta + FOLGA_DA_SESSAO_MS));
  return tokenEmMaos(context);
}

async function tokenEmMaos(context: BrowserContext): Promise<string> {
  const sessao = (await (await context.request.get('/api/auth/session')).json()) as {
    user?: { accessToken?: string };
  } | null;
  const token = sessao?.user?.accessToken;
  if (!token) throw new Error('Este contexto não tem uma sessão web aberta.');
  return token;
}

/** `pedirApi` como quem está com a sessão web aberta neste contexto. */
export async function pedirPelaSessao<T>(
  context: BrowserContext,
  url: string,
  pedido: Omit<Pedido, 'token'>,
): Promise<T> {
  return pedirApi<T>(context.request, url, { ...pedido, token: await tokenDaSessao(context) });
}
