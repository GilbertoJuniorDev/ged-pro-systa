export const NOME_DOCUMENTO_MAX = 200;

/**
 * Nome de um Documento a partir do ficheiro enviado, sem a extensão. A web o propõe ao escolher o
 * ficheiro, e a API o usa quando o nome não veio.
 */
export function nomeDoDocumentoPeloFicheiro(nomeDoFicheiro: string): string {
  const semExtensao = nomeDoFicheiro.replace(/\.[^./\\]+$/, '').trim();
  const base = semExtensao.length >= 2 ? semExtensao : nomeDoFicheiro.trim();
  return base.slice(0, NOME_DOCUMENTO_MAX);
}
