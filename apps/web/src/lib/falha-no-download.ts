import { ApiError } from './api-client';

const MENSAGEM = 'Erro ao baixar o arquivo.';

/** O erro de um download recusado. Só no 503 vale a mensagem da API: ela diz que é temporário. */
export async function falhaNoDownload(response: Response): Promise<ApiError> {
  const body: unknown = response.status === 503 ? await response.json().catch(() => null) : null;
  return new ApiError(mensagemDaApi(body) ?? MENSAGEM, response.status, 'DOWNLOAD_ERROR');
}

/** O que mostrar à pessoa. Sem resposta, ou interrompido, o erro do navegador vem em inglês. */
export function mensagemDaFalhaNoDownload(error: unknown): string {
  return error instanceof ApiError ? error.message : MENSAGEM;
}

function mensagemDaApi(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('error' in body)) return undefined;
  const { error } = body;
  if (typeof error !== 'object' || error === null || !('message' in error)) return undefined;
  return typeof error.message === 'string' ? error.message : undefined;
}
