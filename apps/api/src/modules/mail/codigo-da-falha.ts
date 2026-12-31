/**
 * O que se registra de um e-mail não enviado: só o código. A mensagem do servidor de e-mail pode
 * repetir trechos do que se tentou enviar, com o link.
 */
export function codigoDaFalha(error: unknown): string {
  const { code, responseCode } = (error instanceof Error ? error : {}) as {
    readonly code?: unknown;
    readonly responseCode?: unknown;
  };
  const partes = [code, responseCode].filter((parte) => typeof parte === 'string' || typeof parte === 'number');
  return partes.length > 0 ? partes.join(' ') : 'falha sem código';
}
