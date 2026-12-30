import { RECUSA_DE_DEPARTAMENTO } from '@ged/types';
import type { ApiError as ApiErrorType } from '@/types';
import { activeDepartmentHeader } from './active-department-header';

export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details: unknown;

  constructor(message: string, statusCode: number, code: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown;
  token?: string;
};

interface SuccessBody<T> {
  success: true;
  data: T;
  message: string;
  timestamp: string;
}

interface ErrorBody {
  success: false;
  error: Partial<ApiErrorType>;
  timestamp: string;
}

// Server (SSR/Auth.js): uses API_INTERNAL_URL (Docker-internal, not exposed to browser)
// Client (browser): API_INTERNAL_URL is undefined (no NEXT_PUBLIC_ prefix), falls back to NEXT_PUBLIC_API_URL
const BASE_URL = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? '';

type UnauthorizedHandler = () => void;

/**
 * Handler chamado quando a API responde 401 fora de `/auth/*`.
 *
 * Só é registrado no browser (por `SessionExpiryProvider`). No servidor — onde
 * `lib/auth.ts` chama /auth/login, /auth/refresh e /auth/me — este módulo tem outra
 * instância e o handler permanece `null`, então nunca dispara lá.
 */
let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

let departmentRefusedHandler: (() => void) | null = null;

/** Chamado quando a API recusa o departamento de uma lista ou de um cadastro. Só o `PerfilProvider` o registra. */
export function setDepartmentRefusedHandler(handler: (() => void) | null): void {
  departmentRefusedHandler = handler;
}

function isDepartmentRefused(details: unknown): boolean {
  return typeof details === 'object' && details !== null && 'recusa' in details && details.recusa === RECUSA_DE_DEPARTAMENTO;
}

/** Em `/auth/*` um 401 é o resultado esperado (credencial inválida), não sessão expirada. */
const AUTH_PATHS_PREFIX = '/auth/';

/** O erro de uma resposta recusada. Avisa quem cuida da sessão e do perfil quando for o caso. */
function failure(
  path: string,
  body: Partial<ErrorBody>,
  response: { readonly status: number; readonly statusText: string },
): ApiError {
  const details = body.error ?? {};
  const statusCode = details.statusCode ?? response.status;

  // 401 = access token ausente/inválido/expirado (permissão negada é 403 na API).
  // Não decide nada aqui: só avisa o guard, que revalida a sessão. O access token
  // vive 15min, então um 401 sozinho não significa que a sessão morreu.
  if (statusCode === 401 && !path.startsWith(AUTH_PATHS_PREFIX)) {
    unauthorizedHandler?.();
  }
  if (isDepartmentRefused(details.details)) departmentRefusedHandler?.();

  return new ApiError(
    details.message ?? response.statusText,
    statusCode,
    details.code ?? 'UNKNOWN_ERROR',
    details.details,
  );
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, token, headers: extraHeaders, ...rest } = options;
  const isFormData = body instanceof FormData;

  const headers: Record<string, string> = {
    // FormData sets its own multipart boundary — the browser must generate that header itself
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...activeDepartmentHeader(),
    ...(extraHeaders as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...rest,
    headers,
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });

  if (!response.ok) {
    const errorBody = (await response.json().catch(() => ({}))) as Partial<ErrorBody>;
    throw failure(path, errorBody, response);
  }

  if (response.status === 204 || response.headers.get('content-length') === '0') {
    return undefined as T;
  }

  const json = (await response.json()) as SuccessBody<T>;
  return json.data;
}

function get<T>(path: string, options?: Omit<RequestOptions, 'body'>): Promise<T> {
  return request<T>(path, { ...options, method: 'GET' });
}

function post<T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>): Promise<T> {
  return request<T>(path, { ...options, method: 'POST', body });
}

function put<T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>): Promise<T> {
  return request<T>(path, { ...options, method: 'PUT', body });
}

function patch<T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>): Promise<T> {
  return request<T>(path, { ...options, method: 'PATCH', body });
}

function del<T>(path: string, options?: Omit<RequestOptions, 'body'>): Promise<T> {
  return request<T>(path, { ...options, method: 'DELETE' });
}

/** Código de um envio sem resposta: a API pode tê-lo recebido ou não. */
export const NETWORK_ERROR = 'NETWORK_ERROR';

const UPLOAD_STALL_MS = 120_000;

interface UploadOptions {
  readonly token?: string;
  /** De 0 a 100, só do que já saiu daqui: em 100 a API ainda tem de responder. */
  readonly onProgress?: (percent: number) => void;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * POST de um formulário com ficheiro, com o progresso do envio, que o `fetch` não informa. Sem
 * resposta, ou parado por dois minutos, falha com `NETWORK_ERROR`.
 */
function upload<T>(path: string, form: FormData, { token, onProgress }: UploadOptions = {}): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let stalled: ReturnType<typeof setTimeout>;
    const watch = () => {
      clearTimeout(stalled);
      stalled = setTimeout(() => xhr.abort(), UPLOAD_STALL_MS);
    };
    const fail = () => {
      clearTimeout(stalled);
      reject(new ApiError('Sem resposta do servidor', 0, NETWORK_ERROR));
    };

    xhr.upload.onprogress = (event) => {
      watch();
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onerror = fail;
    xhr.onabort = fail;
    xhr.onload = () => {
      clearTimeout(stalled);
      const body = parseJson(xhr.responseText);
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(failure(path, (body ?? {}) as Partial<ErrorBody>, xhr));
      } else if (body === null) {
        fail();
      } else {
        resolve((body as SuccessBody<T>).data);
      }
    };
    xhr.open('POST', `${BASE_URL}${path}`);
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    for (const [nome, valor] of Object.entries(activeDepartmentHeader())) xhr.setRequestHeader(nome, valor);
    watch();
    xhr.send(form);
  });
}

export const apiClient = { request, get, post, put, patch, delete: del, upload };
