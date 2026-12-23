import { createHash } from 'node:crypto';

/**
 * O id do Documento que um envio cria. Vem também de quem envia: um `envioId` igual ao de outra
 * pessoa, ou ao id de um Documento, nunca chega a ele, e a resposta não diz que ele existe.
 */
export function idDoEnvio(envioId: string, usuarioId: string): string {
  const hex = createHash('sha256').update(`${usuarioId}:${envioId.toLowerCase()}`).digest('hex');
  // UUID versão 8 (RFC 9562): conteúdo definido pela aplicação.
  const variante = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variante}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}
