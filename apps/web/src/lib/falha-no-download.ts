import { ApiError } from './api-client';

const MENSAGEM = 'Erro ao baixar o arquivo.';

/**
 * O erro de um download recusado. A mensagem da API só vale no 503, que diz que é temporário, e no 401 de
 * uma sessão que venceu.
 */
export async function falhaNoDownload(response: Response): Promise<ApiError> {
  const body: unknown = [401, 503].includes(response.status) ? await response.json().catch(() => null) : null;
  const { message, details } = erroDaApi(body);
  const daApi = response.status === 503 || details !== undefined ? message : undefined;
  return new ApiError(daApi ?? MENSAGEM, response.status, 'DOWNLOAD_ERROR', details);
}

/** O que mostrar à pessoa. Sem resposta, ou interrompido, o erro do navegador vem em inglês. */
export function mensagemDaFalhaNoDownload(error: unknown): string {
  return error instanceof ApiError ? error.message : MENSAGEM;
}

function erroDaApi(body: unknown): { readonly message?: string; readonly details?: unknown } {
  if (typeof body !== 'object' || body === null || !('error' in body)) return {};
  const { error } = body;
  if (typeof error !== 'object' || error === null || !('message' in error)) return {};
  return {
    message: typeof error.message === 'string' ? error.message : undefined,
    details: 'details' in error ? error.details : undefined,
  };
}
