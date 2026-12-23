// Pedido inválido, sem permissão, não existe. Fora daqui, o 401: a sessão se renova e a nova tentativa passa.
const REFUSED: readonly unknown[] = [400, 403, 404];

/** `retry` das consultas: a recusa da API não muda ao tentar de novo, e a tela responde na hora. */
export function retryUnlessRefused(failureCount: number, error: Error): boolean {
  return !('statusCode' in error && REFUSED.includes(error.statusCode)) && failureCount < 3;
}
