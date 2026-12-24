import { HttpException } from '@nestjs/common';

/**
 * O Express recusa um pedido (corpo grande demais, charset desconhecido) com um erro que não
 * é do Nest, mas traz o status e diz com `expose` que a mensagem foi escrita para o cliente.
 * Vira a exceção HTTP equivalente; qualquer outro valor volta como veio.
 */
export function comoExcecaoHttp(lancado: unknown): unknown {
  return ehErroDoPedido(lancado)
    ? new HttpException(lancado.message, lancado.status, { cause: lancado })
    : lancado;
}

function ehErroDoPedido(erro: unknown): erro is Error & { readonly status: number } {
  if (!(erro instanceof Error) || erro instanceof HttpException) return false;
  if (!('expose' in erro) || erro.expose !== true) return false;
  return 'status' in erro && typeof erro.status === 'number' && erro.status >= 400 && erro.status < 500;
}
